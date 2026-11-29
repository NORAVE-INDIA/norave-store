// Package pincode finds the city and state of an Indian pin code, so the address form fills them in and checkout can
// refuse a pin code from another state.
//
// The list is India Post's All India Pincode Directory from data.gov.in (Government Open Data License India),
// shrunk to one line per pin code: the pin code, its district (used as the city) and its GST state codes, the main one
// first. A pin code missing from the list (new since the list was taken) is asked of the free api.postalpincode.in as
// a backup, for the form only; checkout never waits on an outside service.
package pincode

import (
	"bufio"
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

//go:embed pincodes.tsv
var raw []byte

var pinRe = regexp.MustCompile(`^[1-9][0-9]{5}$`)

// Place is where a pin code is: the city to fill in and the GST state codes it belongs to, the main one first.
type Place struct {
	City   string
	States []string
}

// State is the state to fill in.
func (p Place) State() string { return p.States[0] }

// In says whether the pin code belongs to a state.
func (p Place) In(state string) bool {
	for _, s := range p.States {
		if s == state {
			return true
		}
	}
	return false
}

var load = sync.OnceValue(func() map[string]Place {
	out := make(map[string]Place, 20000)
	sc := bufio.NewScanner(bytes.NewReader(raw))
	for sc.Scan() {
		f := strings.Split(sc.Text(), "\t")
		if len(f) == 3 {
			out[f[0]] = Place{City: f[1], States: strings.Split(f[2], ",")}
		}
	}
	return out
})

// Local finds a pin code in the list.
func Local(pin string) (Place, bool) {
	p, ok := load()[strings.TrimSpace(pin)]
	return p, ok
}

// Finder looks a pin code up in the list, then in the backup service. StateCode turns a state's name into its GST
// state code (checkout's own table), so the state list stays in one place.
type Finder struct {
	Client    *http.Client
	BackupURL string // "https://api.postalpincode.in/pincode/", the pin code is added at the end
	StateCode func(name string) string

	mu       sync.Mutex
	downTill time.Time
}

// Find answers where a pin code is, or false when nobody knows it.
func (f *Finder) Find(ctx context.Context, pin string) (Place, bool) {
	pin = strings.TrimSpace(pin)
	if !pinRe.MatchString(pin) {
		return Place{}, false
	}
	if p, ok := Local(pin); ok {
		return p, true
	}
	return f.backup(ctx, pin)
}

// backup asks the outside service. When it fails it is left alone for a minute, so a service that is down is not
// asked again on every pin code.
func (f *Finder) backup(ctx context.Context, pin string) (Place, bool) {
	if f.Client == nil || f.BackupURL == "" || f.StateCode == nil {
		return Place{}, false
	}
	f.mu.Lock()
	down := time.Now().Before(f.downTill)
	f.mu.Unlock()
	if down {
		return Place{}, false
	}
	p, err := f.ask(ctx, pin)
	if err != nil {
		f.mu.Lock()
		f.downTill = time.Now().Add(time.Minute)
		f.mu.Unlock()
		return Place{}, false
	}
	return p, p.City != ""
}

func (f *Finder) ask(ctx context.Context, pin string) (Place, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, f.BackupURL+pin, nil) //nolint:gosec // fixed address from config, pin is six digits (pinRe)
	if err != nil {
		return Place{}, err
	}
	res, err := f.Client.Do(req) //nolint:gosec // same request as above
	if err != nil {
		return Place{}, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return Place{}, fmt.Errorf("pin code service answered %d", res.StatusCode)
	}
	var body []struct {
		Status     string `json:"Status"`
		PostOffice []struct {
			District string `json:"District"`
			State    string `json:"State"`
		} `json:"PostOffice"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 256<<10)).Decode(&body); err != nil {
		return Place{}, err
	}
	if len(body) == 0 || body[0].Status != "Success" || len(body[0].PostOffice) == 0 {
		return Place{}, nil // a clear "not known", not a failure
	}
	po := body[0].PostOffice[0]
	code := f.StateCode(po.State)
	if code == "" || !printable(po.District) {
		return Place{}, nil
	}
	return Place{City: strings.TrimSpace(po.District), States: []string{code}}, nil
}

func printable(s string) bool {
	s = strings.TrimSpace(s)
	if s == "" || len(s) > 60 {
		return false
	}
	for _, r := range s {
		if r < ' ' || r > '~' {
			return false
		}
	}
	return true
}
