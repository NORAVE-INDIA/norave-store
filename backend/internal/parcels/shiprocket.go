// Package parcels keeps where each parcel is (tracking step T2, TRACKING-PAGE-PLAN.md): Shiprocket tells the store
// every scan through its webhook, and an hourly check asks it about parcels with no news, so NORAVÉ's own tracking
// page can show the parcel and a shopper never visits a courier's site. Only scans are kept here; orders are moved
// by Mission Control alone.
package parcels

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// DefaultBase is Shiprocket's API.
const DefaultBase = "https://apiv2.shiprocket.in/v1/external"

// MaxAWBs is the most tracking numbers Shiprocket answers in one call.
const MaxAWBs = 50

// ErrNotSetUp is no Shiprocket API user saved in Mission Control yet.
var ErrNotSetUp = errors.New("parcels: Shiprocket is not set up")

// Scan is one step of a parcel as the courier reported it.
type Scan struct {
	At       time.Time
	Activity string // the courier's own words, for the team only
	Location string // the courier's place name, turned into a city for shoppers
	Status   int    // Shiprocket's status number (sr-status), 0 when it gave none
}

// Tracking is what Shiprocket knows of one parcel.
type Tracking struct {
	AWB        string
	Status     int // the parcel's current Shiprocket status number
	ExpectedBy *time.Time
	Scans      []Scan
}

// Client talks to Shiprocket's API as one API user. Its login lasts 10 days; the client signs in again a day
// early, and once more when Shiprocket answers 401.
type Client struct {
	Base     string
	HTTP     *http.Client
	Email    string
	Password string
	now      func() time.Time

	mu      sync.Mutex
	token   string
	expires time.Time
	pickup  string // the primary pickup pin code, kept an hour (5a4)
	pickAt  time.Time
}

// NewClient is a client for an API user, with 10 second calls.
func NewClient(email, password string) *Client {
	return &Client{Base: DefaultBase, HTTP: &http.Client{Timeout: 10 * time.Second}, Email: email, Password: password, now: time.Now}
}

func (c *Client) login(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.token != "" && c.now().Before(c.expires) {
		return c.token, nil
	}
	body, _ := json.Marshal(map[string]string{"email": c.Email, "password": c.Password})
	var out struct {
		Token string `json:"token"`
	}
	if err := c.call(ctx, http.MethodPost, "/auth/login", "", body, &out); err != nil {
		return "", fmt.Errorf("shiprocket login: %w", err)
	}
	if out.Token == "" {
		return "", errors.New("shiprocket login: no token in the answer")
	}
	c.token, c.expires = out.Token, c.now().Add(9*24*time.Hour)
	return c.token, nil
}

// errUnauthorized is Shiprocket refusing the token, so the client signs in again once.
var errUnauthorized = errors.New("shiprocket: unauthorized")

func (c *Client) call(ctx context.Context, method, path, token string, body []byte, out any) error {
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(c.Base, "/")+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return err
	}
	switch {
	case resp.StatusCode == http.StatusUnauthorized:
		return errUnauthorized
	case resp.StatusCode >= 300:
		var said struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(raw, &said)
		return &answerError{Status: resp.StatusCode, Message: said.Message}
	}
	return json.Unmarshal(raw, out)
}

// answerError is Shiprocket answering with an error status, with its own words when it gave any.
type answerError struct {
	Status  int
	Message string
}

func (e *answerError) Error() string { return fmt.Sprintf("shiprocket answered %d", e.Status) }

// authed calls Shiprocket signed in, signing in again once when it refuses the token.
func (c *Client) authed(ctx context.Context, method, path string, body []byte, out any) error {
	for try := 0; ; try++ {
		token, err := c.login(ctx)
		if err != nil {
			return err
		}
		err = c.call(ctx, method, path, token, body, out)
		if errors.Is(err, errUnauthorized) && try == 0 {
			c.mu.Lock()
			c.token = ""
			c.mu.Unlock()
			continue
		}
		return err
	}
}

// Track asks about up to MaxAWBs parcels at once. A parcel Shiprocket does not know is left out of the answer.
func (c *Client) Track(ctx context.Context, awbs []string) ([]Tracking, error) {
	if len(awbs) == 0 {
		return nil, nil
	}
	if len(awbs) > MaxAWBs {
		awbs = awbs[:MaxAWBs]
	}
	body, _ := json.Marshal(map[string][]string{"awbs": awbs})
	var out map[string]struct {
		TrackingData trackingData `json:"tracking_data"`
	}
	if err := c.authed(ctx, http.MethodPost, "/courier/track/awbs", body, &out); err != nil {
		return nil, fmt.Errorf("shiprocket track: %w", err)
	}
	res := make([]Tracking, 0, len(out))
	for awb, v := range out {
		if t, ok := v.TrackingData.tracking(awb); ok {
			res = append(res, t)
		}
	}
	return res, nil
}

// trackingData is the tracking answer of one parcel.
type trackingData struct {
	ShipmentStatus int            `json:"shipment_status"`
	Activities     []activityJSON `json:"shipment_track_activities"`
	ETD            string         `json:"etd"`
	Track          []struct {
		EDD string `json:"edd"`
	} `json:"shipment_track"`
}

type activityJSON struct {
	Date     string          `json:"date"`
	Activity string          `json:"activity"`
	Location string          `json:"location"`
	SRStatus json.RawMessage `json:"sr-status"`
}

func (d trackingData) tracking(awb string) (Tracking, bool) {
	if awb == "" {
		return Tracking{}, false
	}
	t := Tracking{AWB: awb, Status: d.ShipmentStatus, ExpectedBy: shiprocketTime(d.ETD)}
	if t.ExpectedBy == nil && len(d.Track) > 0 {
		t.ExpectedBy = shiprocketTime(d.Track[0].EDD)
	}
	for _, a := range d.Activities {
		if s, ok := a.scan(); ok {
			t.Scans = append(t.Scans, s)
		}
	}
	return t, true
}

func (a activityJSON) scan() (Scan, bool) {
	at := shiprocketTime(a.Date)
	if at == nil {
		return Scan{}, false
	}
	return Scan{At: *at, Activity: clip(a.Activity, 300), Location: a.Location, Status: statusNumber(a.SRStatus)}, true
}

// Webhook is the body Shiprocket posts on every new scan.
type Webhook struct {
	AWB             string         `json:"awb"`
	CurrentStatusID int            `json:"current_status_id"`
	ShipmentStatus  int            `json:"shipment_status_id"`
	ETD             string         `json:"etd"`
	Scans           []activityJSON `json:"scans"`
}

// Tracking turns the webhook body into the same shape as Track's answer.
func (w Webhook) Tracking() (Tracking, bool) {
	status := w.ShipmentStatus
	if status == 0 {
		status = w.CurrentStatusID
	}
	return trackingData{ShipmentStatus: status, Activities: w.Scans, ETD: w.ETD}.tracking(strings.TrimSpace(w.AWB))
}

// statusNumber reads sr-status, which Shiprocket sends as a number, a string number or "NA".
func statusNumber(raw json.RawMessage) int {
	s := strings.Trim(string(raw), `" `)
	n, err := strconv.Atoi(s)
	if err != nil {
		return 0
	}
	return n
}

var ist = time.FixedZone("IST", 5*60*60+30*60)

// shiprocketTime reads Shiprocket's times, given in IST without a zone: "2023-05-19 11:59:16" or "23 05 2023 11:43:52".
func shiprocketTime(s string) *time.Time {
	s = strings.TrimSpace(s)
	for _, layout := range []string{"2006-01-02 15:04:05", "02 01 2006 15:04:05", "2006-01-02"} {
		if t, err := time.ParseInLocation(layout, s, ist); err == nil {
			return &t
		}
	}
	return nil
}

func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if len([]rune(s)) <= n {
		return s
	}
	return string([]rune(s)[:n])
}
