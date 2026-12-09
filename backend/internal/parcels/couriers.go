package parcels

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Arrives by on the product page (Phase 5a4): how many days the courier Shiprocket recommends takes a parcel from
// NORAVÉ's pickup address to a shopper's pin code. Reading couriers costs nothing in Shiprocket.

// Reach is what Shiprocket says about a pin code: whether any courier takes a parcel there, and in how many days its
// pick does (0 when it gave no days).
type Reach struct {
	Reaches bool
	Days    int
}

// ErrNoPickup is Shiprocket having no primary pickup address, so it cannot say where a parcel starts.
var ErrNoPickup = errors.New("parcels: Shiprocket has no primary pickup address")

// parcelGrams is the parcel asked about: a boxed belt or wallet. A heavier box rarely changes the days.
const parcelGrams = 500

// reachFor is how long an answer for a pin code is kept, and keptMax how many are kept before all are let go.
const (
	reachFor = 6 * time.Hour
	keptMax  = 5000
)

type keptReach struct {
	Reach
	at time.Time
}

// reaches keeps the answers per pin code, so a busy product page asks Shiprocket once per pin code in a while.
type reaches struct {
	mu   sync.Mutex
	pins map[string]keptReach
}

// CourierDays answers for a six digit pin code. ErrNotSetUp when no Shiprocket API user is saved; any other error is
// Shiprocket not answering, and is never kept.
func (s *Service) CourierDays(ctx context.Context, pin string) (Reach, error) {
	now := time.Now()
	s.kept.mu.Lock()
	k, ok := s.kept.pins[pin]
	s.kept.mu.Unlock()
	if ok && now.Sub(k.at) < reachFor {
		return k.Reach, nil
	}
	c, err := s.clientFor(ctx)
	if err != nil {
		return Reach{}, err
	}
	r, err := c.courierDays(ctx, pin)
	if err != nil {
		return Reach{}, err
	}
	s.kept.mu.Lock()
	if s.kept.pins == nil || len(s.kept.pins) >= keptMax {
		s.kept.pins = map[string]keptReach{}
	}
	s.kept.pins[pin] = keptReach{Reach: r, at: now}
	s.kept.mu.Unlock()
	return r, nil
}

// pickupPin is the primary pickup address's pin code, kept an hour.
func (c *Client) pickupPin(ctx context.Context) (string, error) {
	c.mu.Lock()
	if c.pickup != "" && c.now().Sub(c.pickAt) < time.Hour {
		p := c.pickup
		c.mu.Unlock()
		return p, nil
	}
	c.mu.Unlock()
	var out struct {
		Data struct {
			Addresses []struct {
				Pincode json.RawMessage `json:"pin_code"`
				Primary int             `json:"is_primary_location"`
			} `json:"shipping_address"`
		} `json:"data"`
	}
	if err := c.authed(ctx, http.MethodGet, "/settings/company/pickup", nil, &out); err != nil {
		return "", err
	}
	for _, a := range out.Data.Addresses {
		if pin := digitsOf(a.Pincode); a.Primary == 1 && len(pin) == 6 {
			c.mu.Lock()
			c.pickup, c.pickAt = pin, c.now()
			c.mu.Unlock()
			return pin, nil
		}
	}
	return "", ErrNoPickup
}

// courierDays asks which couriers take a prepaid parcel from the pickup address to the pin code.
func (c *Client) courierDays(ctx context.Context, to string) (Reach, error) {
	from, err := c.pickupPin(ctx)
	if err != nil {
		return Reach{}, err
	}
	q := url.Values{"pickup_postcode": {from}, "delivery_postcode": {to}, "weight": {strconv.FormatFloat(parcelGrams/1000.0, 'f', -1, 64)}, "cod": {"0"}}
	var out struct {
		Status int `json:"status"`
		Data   struct {
			Recommended int `json:"recommended_courier_company_id"`
			Companies   []struct {
				ID   int             `json:"courier_company_id"`
				Days json.RawMessage `json:"estimated_delivery_days"`
			} `json:"available_courier_companies"`
		} `json:"data"`
	}
	err = c.authed(ctx, http.MethodGet, "/courier/serviceability/?"+q.Encode(), nil, &out)
	var said *answerError
	if errors.As(err, &said) && said.Status == http.StatusNotFound && said.Message != "" && !strings.EqualFold(said.Message, "404 Not Found") {
		return Reach{}, nil // Shiprocket's word for a pin code no courier reaches; a bare 404 is a wrong address, an error
	}
	if err != nil {
		return Reach{}, err
	}
	if out.Status == http.StatusNotFound || len(out.Data.Companies) == 0 {
		return Reach{}, nil
	}
	// Shiprocket's pick, or the first courier when it named none, as Mission Control books.
	pick := out.Data.Companies[0]
	for _, co := range out.Data.Companies {
		if co.ID == out.Data.Recommended {
			pick = co
		}
	}
	// No days given reads 0: a courier goes there, but the store cannot promise a day.
	days, _ := strconv.Atoi(digitsOf(pick.Days))
	return Reach{Reaches: true, Days: min(max(days, 0), 15)}, nil
}

// digitsOf reads the leading whole number Shiprocket sends either as a number or as text ("4", 4, "3-4" is 3).
func digitsOf(raw json.RawMessage) string {
	text := strings.TrimSpace(strings.Trim(string(raw), `"`))
	end := 0
	for end < len(text) && text[end] >= '0' && text[end] <= '9' {
		end++
	}
	return text[:end]
}
