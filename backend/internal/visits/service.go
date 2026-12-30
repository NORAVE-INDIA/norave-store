package visits

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

// JoinWindow is how long a visit stays open after its last event.
const JoinWindow = 30 * time.Minute

// TeamKeyName is the store secret Mission Control saves the Do not count key under.
const TeamKeyName = "analytics_team_key"

// VisitInfo is the visit part of a batch.
type VisitInfo struct {
	ID        string `json:"id"`
	Visitor   string `json:"visitor"`
	Day       string `json:"day"`
	Consent   bool   `json:"consent"`
	Landing   string `json:"landing"`
	Referrer  string `json:"referrer"`
	UserAgent string `json:"user_agent"`
	City      string `json:"city"`
	Region    string `json:"region"`
	Team      string `json:"team"`
}

// Request is the body of POST /v1/events.
type Request struct {
	Visit  VisitInfo  `json:"visit"`
	Events []RawEvent `json:"events"`
}

// ExistingVisit is what the join rule reads about a visit.
type ExistingVisit struct {
	DayID  string
	LastAt time.Time
}

// NewVisit is a visit about to be created.
type NewVisit struct {
	VisitorID        string // empty when none
	DayID            string
	StartedAt        time.Time
	LandingPath      string
	Origin           Origin
	Device           string
	City, Region     string
	ReturningVisitor bool
	Consent          bool
}

// Touch moves a visit forward after a batch.
type Touch struct {
	LastAt   time.Time
	LastPath string // empty keeps the old one
	Pages    int
	Side     string // men, women or both; empty when the batch opened neither side
}

// Tx is the visit work done inside one transaction.
type Tx interface {
	FindVisit(ctx context.Context, id string) (ExistingVisit, bool, error)
	HasEarlierVisit(ctx context.Context, visitorID string) (bool, error)
	InsertVisit(ctx context.Context, v NewVisit) (string, error)
	InsertEvent(ctx context.Context, visitID string, e Event) error
	TouchVisit(ctx context.Context, visitID string, t Touch) error
}

// Store runs fn in one transaction, committed only when fn returns nil.
type Store interface {
	InTx(ctx context.Context, fn func(Tx) error) error
}

// SecretReader reads a store secret. *storesecrets.Reader satisfies it. A nil reader means no secrets.
type SecretReader interface {
	Get(ctx context.Context, name string) (string, error)
}

// Status is what the website is told.
type Status int

// The answers of Record.
const (
	Counted Status = iota // 200
	Ignored               // 202: a robot or a team device, nothing saved
)

// Service records batches.
type Service struct {
	Store    Store
	Secrets  SecretReader
	OwnHosts []string
	Now      func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

// teamKey returns the Do not count key, or "" when it is not set or cannot be read (then everyone counts).
func (s *Service) teamKey(ctx context.Context) string {
	if s.Secrets == nil {
		return ""
	}
	key, err := s.Secrets.Get(ctx, TeamKeyName)
	if err != nil {
		return ""
	}
	return key
}

// TeamKeyState reads the key for the check endpoint: ok false means it is not set.
func (s *Service) TeamKeyState(ctx context.Context) (string, bool, error) {
	if s.Secrets == nil {
		return "", false, nil
	}
	key, err := s.Secrets.Get(ctx, TeamKeyName)
	if errors.Is(err, storesecrets.ErrNotSet) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return key, key != "", nil
}

// Record counts one batch and returns the visit it belongs to.
func (s *Service) Record(ctx context.Context, req Request) (string, Status, error) {
	v := req.Visit
	if IsBot(v.UserAgent) {
		return "", Ignored, nil
	}
	if v.Team != "" && ValidTeamValue(s.teamKey(ctx), v.Team) {
		return "", Ignored, nil
	}
	now := s.now()
	events := CleanEvents(req.Events, now)
	if len(events) == 0 {
		return knownID(v.ID), Counted, nil
	}

	var visitID string
	var created *NewVisit
	err := s.Store.InTx(ctx, func(tx Tx) error {
		visitID, created = "", nil
		if id := knownID(v.ID); id != "" {
			ex, found, err := tx.FindVisit(ctx, id)
			if err != nil {
				return err
			}
			if found && ex.DayID == v.Day && now.Sub(ex.LastAt) <= JoinWindow {
				visitID = id
			}
		}
		if visitID == "" {
			nv, err := s.newVisit(ctx, tx, v, events, now)
			if err != nil {
				return err
			}
			if visitID, err = tx.InsertVisit(ctx, nv); err != nil {
				return err
			}
			created = &nv
		}
		touch := Touch{}
		for _, e := range events {
			if e.At.After(touch.LastAt) {
				touch.LastAt = e.At
			}
			if e.Name == "side" {
				touch.Side = withSide(touch.Side, e.Props)
				continue
			}
			if err := tx.InsertEvent(ctx, visitID, e); err != nil {
				return err
			}
			if e.Name == "page_view" {
				touch.Pages++
				touch.LastPath = e.Path
			}
		}
		return tx.TouchVisit(ctx, visitID, touch)
	})
	if err != nil {
		return "", Counted, fmt.Errorf("record visit: %w", err)
	}
	if created != nil {
		logNewVisit(ctx, *created)
	}
	return visitID, Counted, nil
}

func (s *Service) newVisit(ctx context.Context, tx Tx, v VisitInfo, events []Event, now time.Time) (NewVisit, error) {
	landing, query := v.Landing, url.Values{}
	if i := strings.IndexByte(landing, '?'); i >= 0 {
		query, _ = url.ParseQuery(landing[i+1:])
	}
	path, ok := CleanPath(landing)
	if !ok {
		path = events[0].Path
	}
	nv := NewVisit{
		DayID: v.Day, StartedAt: now, LandingPath: path,
		Origin: OriginOf(query, v.Referrer, v.UserAgent, s.OwnHosts),
		Device: DeviceOf(v.UserAgent),
		City:   Clean(v.City, 100), Region: Clean(v.Region, 100),
		Consent: v.Consent,
	}
	if v.Consent && ValidVisitor(v.Visitor) {
		nv.VisitorID = v.Visitor
		earlier, err := tx.HasEarlierVisit(ctx, v.Visitor)
		if err != nil {
			return NewVisit{}, err
		}
		nv.ReturningVisitor = earlier
	}
	return nv, nil
}

// withSide adds the side one page belongs to: the other one than before makes it both.
func withSide(had string, props json.RawMessage) string {
	var p struct{ Side string }
	if json.Unmarshal(props, &p) != nil || p.Side == "" || p.Side == had {
		return had
	}
	if had == "" {
		return p.Side
	}
	return "both"
}

// knownID returns id when it is a well formed uuid, else "".
func knownID(id string) string {
	if _, ok := ParseUUID(id); !ok {
		return ""
	}
	return strings.ToLower(id)
}

func logNewVisit(ctx context.Context, nv NewVisit) {
	from := map[string]string{
		"direct": "straight in", "other": "another site", "ai": "an AI assistant", "duckduckgo": "DuckDuckGo", "whatsapp": "WhatsApp",
	}[nv.Origin.Source]
	if from == "" {
		from = strings.ToUpper(nv.Origin.Source[:1]) + nv.Origin.Source[1:]
	}
	phrase := "from " + from
	if nv.Origin.Source == "direct" {
		phrase = "that came " + from
	}
	slog.InfoContext(ctx, fmt.Sprintf("New visit %s on a %s", phrase, nv.Device),
		"source", nv.Origin.Source, "device", nv.Device, "city", nv.City)
}
