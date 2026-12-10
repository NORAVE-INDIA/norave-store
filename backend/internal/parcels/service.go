package parcels

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// The parcel's steps in NORAVÉ's words, the only ones a shopper ever sees.
const (
	StepLeftUs         = "left_us"
	StepOnTheRoad      = "on_the_road"
	StepOutForDelivery = "out_for_delivery"
	StepDelivered      = "delivered"
	StepAttention      = "attention" // a missed delivery, a hold, a return to us: the team follows up
)

// StepOf turns Shiprocket's status number into our step, or "" when the number says nothing a shopper needs
// (the parcel then keeps its last step). Numbers from Shiprocket's API docs, read 2 Dec 2026.
func StepOf(status int) string {
	switch status {
	case 6, 42, 51: // shipped, picked up, handed over to the courier
		return StepLeftUs
	case 18, 38, 22, 50, 55: // in transit, at the destination hub, delayed, in flight, connection aligned
		return StepOnTheRoad
	case 17: // out for delivery
		return StepOutForDelivery
	case 7, 26: // delivered, fulfilled
		return StepDelivered
	// returns to us, lost, damaged, undelivered, misrouted, and partly delivered (never shown as delivered, and never
	// enough for Mission Control to mark the order delivered)
	case 9, 10, 12, 14, 21, 23, 24, 25, 39, 40, 41, 46, 75, 76, 77, 78:
		return StepAttention
	}
	return ""
}

// City is the courier's place name as a shopper reads it, the town only: "Jaipur_Sez_GW (Rajasthan)" is Jaipur and
// "MADANPALLI, Madanapalli, ANDHRA PRADESH" is Madanapalli. Hub codes and courier names never pass.
func City(location string) string {
	l := strings.TrimSpace(location)
	if l == "" || strings.EqualFold(l, "NA") {
		return ""
	}
	var town string
	parts := strings.Split(l, ",")
	switch {
	case len(parts) >= 3 && !strings.EqualFold(strings.TrimSpace(parts[len(parts)-1]), "india"):
		town = parts[1] // the courier's place code, the town, the state
	case len(parts) >= 2:
		town = parts[0] // the town, the state (and the country)
	default:
		fields := strings.FieldsFunc(l, func(r rune) bool { return r == '_' || r == '(' || r == ')' || r == ',' || r == '/' })
		if len(fields) == 0 {
			return ""
		}
		town = fields[0]
	}
	town = strings.TrimSpace(town)
	if town == "" || strings.ContainsAny(town, "0123456789") {
		return ""
	}
	return clip(titleCase(town), 80)
}

func titleCase(s string) string {
	words := strings.Fields(strings.ToLower(s))
	for i, w := range words {
		r := []rune(w)
		r[0] = unicode.ToUpper(r[0])
		words[i] = string(r)
	}
	return strings.Join(words, " ")
}

// Secrets is the part of the store secrets reader the service needs.
type Secrets interface {
	Get(ctx context.Context, name string) (string, error)
}

// Store secret names, written by Mission Control's Shiprocket integration.
const (
	secretEmail    = "shiprocket_email"
	secretPassword = "shiprocket_password"
	secretWebhook  = "shiprocket_webhook_token"
)

// Service saves what Shiprocket says about parcels.
type Service struct {
	Pool    *pgxpool.Pool
	Secrets Secrets
	// Base points the client at a fake Shiprocket in tests; "" is Shiprocket itself.
	Base string
	// Changed hears of every order whose parcel news was saved (live updates, S12g-2b); nil hears nothing.
	Changed func(ctx context.Context, orderID string)

	// StandIn is a local run pointed at the stand-in Shiprocket (DEV_SHIPROCKET_ADDR): any sign in works there, so no
	// saved API user is needed.
	StandIn bool

	mu     sync.Mutex
	client *Client
	kept   reaches
}

// clientFor is the client for the saved API user, kept while the email and password stay the same.
func (s *Service) clientFor(ctx context.Context) (*Client, error) {
	if s.StandIn {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.client == nil {
			s.client = NewClient("stand-in@example.invalid", "stand-in")
			s.client.Base = s.Base
		}
		return s.client, nil
	}
	if s.Secrets == nil {
		return nil, ErrNotSetUp
	}
	email, err := s.Secrets.Get(ctx, secretEmail)
	if err != nil {
		return nil, notSetUp(err)
	}
	password, err := s.Secrets.Get(ctx, secretPassword)
	if err != nil {
		return nil, notSetUp(err)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.client == nil || s.client.Email != email || s.client.Password != password {
		s.client = NewClient(email, password)
		if s.Base != "" {
			s.client.Base = s.Base
		}
	}
	return s.client, nil
}

func notSetUp(err error) error {
	if errors.Is(err, storesecrets.ErrNotSet) {
		return ErrNotSetUp
	}
	return err
}

// WebhookTokenOK reports whether the x-api-key header matches the token saved in Mission Control. No token saved
// refuses every call, so the address never takes scans from anyone else.
func (s *Service) WebhookTokenOK(ctx context.Context, got string) bool {
	if s.Secrets == nil || got == "" {
		return false
	}
	want, err := s.Secrets.Get(ctx, secretWebhook)
	if err != nil || want == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(got), []byte(want)) == 1
}

// Apply saves one parcel's tracking: its step and expected day, and every scan once. A return pickup's number moves
// its request instead (5b3). A tracking number that is neither is skipped (false), never an error, so Shiprocket is
// always answered 200.
func (s *Service) Apply(ctx context.Context, t Tracking) (bool, error) {
	q := dbq.New(s.Pool)
	o, err := q.OrderByAWB(ctx, t.AWB)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.applyReturn(ctx, q, t)
	}
	if err != nil {
		return false, fmt.Errorf("find the order of a parcel: %w", err)
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qt := dbq.New(tx)
	var expected pgtype.Timestamptz
	if t.ExpectedBy != nil {
		expected = pgtype.Timestamptz{Time: *t.ExpectedBy, Valid: true}
	}
	latest := newestScan(t)
	if err := qt.SaveParcel(ctx, dbq.SaveParcelParams{OrderID: o.ID, Awb: t.AWB, Step: StepOf(t.Status), ExpectedBy: expected, LatestScanAt: latest}); err != nil {
		return false, fmt.Errorf("save the parcel: %w", err)
	}
	for _, sc := range t.Scans {
		var st *int32
		if sc.Status != 0 {
			n := int32(sc.Status) //nolint:gosec // Shiprocket's status numbers are small
			st = &n
		}
		if err := qt.AddParcelEvent(ctx, dbq.AddParcelEventParams{OrderID: o.ID, Awb: t.AWB, At: pgtype.Timestamptz{Time: sc.At, Valid: true},
			Step: StepOf(sc.Status), City: City(sc.Location), Activity: sc.Activity, SrStatus: st}); err != nil {
			return false, fmt.Errorf("save a scan: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return false, err
	}
	slog.InfoContext(ctx, "Parcel news saved", "order", o.Number, "step", StepOf(t.Status), "scans", len(t.Scans))
	if s.Changed != nil {
		s.Changed(ctx, visits.FormatUUID(o.ID))
	}
	return true, nil
}

// newestScan is the time of a parcel's newest scan, unset when it has none.
func newestScan(t Tracking) pgtype.Timestamptz {
	var latest pgtype.Timestamptz
	for _, sc := range t.Scans {
		if !latest.Valid || sc.At.After(latest.Time) {
			latest = pgtype.Timestamptz{Time: sc.At, Valid: true}
		}
	}
	return latest
}

// applyReturn moves a return pickup on with its newest scan: picked up is on its way, delivered to us is arrived.
func (s *Service) applyReturn(ctx context.Context, q *dbq.Queries, t Tracking) (bool, error) {
	r, err := q.ReturnByPickupAWB(ctx, t.AWB)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("find the return of a pickup: %w", err)
	}
	latest := newestScan(t)
	state, err := q.SaveReturnTracking(ctx, dbq.SaveReturnTrackingParams{ID: r.ID, Step: StepOf(t.Status), ScanAt: latest})
	if err != nil {
		return false, fmt.Errorf("save a return pickup's news: %w", err)
	}
	slog.InfoContext(ctx, "Return pickup news saved", "return", r.Number, "step", StepOf(t.Status), "state", state)
	if s.Changed != nil {
		s.Changed(ctx, visits.FormatUUID(r.OrderID))
	}
	return true, nil
}

// Sweep is the hourly safety net: it asks Shiprocket about parcels on the road and return pickups (5b3) with no news
// for 6 hours, so a lost webhook never leaves a page stale. Not set up yet is not an error.
func (s *Service) Sweep(ctx context.Context, now time.Time) (int, error) {
	before := pgtype.Timestamptz{Time: now.Add(-6 * time.Hour), Valid: true}
	rows, err := dbq.New(s.Pool).ParcelsToCheck(ctx, before)
	if err != nil {
		return 0, fmt.Errorf("read parcels to check: %w", err)
	}
	pickups, err := dbq.New(s.Pool).ReturnPickupsToCheck(ctx, before)
	if err != nil {
		return 0, fmt.Errorf("read return pickups to check: %w", err)
	}
	// One Shiprocket call answers MaxAWBs numbers: pickups take the room parcels leave, the rest wait an hour.
	pickups = pickups[:min(len(pickups), max(0, MaxAWBs-len(rows)))]
	if len(rows)+len(pickups) == 0 {
		return 0, nil
	}
	c, err := s.clientFor(ctx)
	if errors.Is(err, ErrNotSetUp) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	awbs := make([]string, 0, len(rows)+len(pickups))
	for _, r := range rows {
		awbs = append(awbs, r.Awb)
	}
	for _, p := range pickups {
		awbs = append(awbs, p.Awb)
	}
	found, err := c.Track(ctx, awbs)
	if err != nil {
		return 0, err
	}
	// A number Shiprocket does not know (a parcel sent another way) is marked as checked, so it never keeps the
	// others waiting at the front of the hourly queue.
	known := map[string]bool{}
	for _, t := range found {
		known[strings.ToLower(t.AWB)] = true
	}
	q := dbq.New(s.Pool)
	for _, r := range rows {
		if !known[strings.ToLower(r.Awb)] {
			if err := q.SaveParcel(ctx, dbq.SaveParcelParams{OrderID: r.ID, Awb: r.Awb}); err != nil {
				return 0, fmt.Errorf("mark an unknown parcel checked: %w", err)
			}
		}
	}
	for _, p := range pickups {
		if !known[strings.ToLower(p.Awb)] {
			if err := q.MarkReturnPickupChecked(ctx, p.ID); err != nil {
				return 0, fmt.Errorf("mark an unknown return pickup checked: %w", err)
			}
		}
	}
	saved := 0
	var errs []error
	for _, t := range found {
		ok, err := s.Apply(ctx, t)
		if err != nil {
			errs = append(errs, err)
		}
		if ok {
			saved++
		}
	}
	return saved, errors.Join(errs...)
}
