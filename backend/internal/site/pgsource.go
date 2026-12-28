package site

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Reader is what PGSource reads. *dbq.Queries satisfies it.
type Reader interface {
	GetPublishedSite(ctx context.Context) (dbq.ContentPublicSiteV1, error)
}

// PGSource reads the site Mission Control published (content_public.site_v1).
type PGSource struct{ Q Reader }

// Site returns the published site, or ErrNotPublished when there is none (or its brand name is blank).
func (p PGSource) Site(ctx context.Context) (Site, error) {
	row, err := p.Q.GetPublishedSite(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return Site{}, ErrNotPublished
	}
	if err != nil {
		return Site{}, fmt.Errorf("read published site: %w", err)
	}
	s, err := Decode(row.Payload)
	if err != nil {
		v := 0
		if row.Version != nil {
			v = int(*row.Version)
		}
		slog.ErrorContext(ctx, "Published site could not be read", "error", err, "version", v)
		return Site{}, err
	}
	if s.Brand.Name == "" {
		slog.WarnContext(ctx, "Published site is empty")
		return Site{}, ErrNotPublished
	}
	return s, nil
}

// Decode turns a published payload into a Site. Unknown keys are ignored so Mission Control can add new ones
// first. Lists are never null in the answer.
func Decode(payload []byte) (Site, error) {
	var s Site
	if err := json.Unmarshal(payload, &s); err != nil {
		return Site{}, fmt.Errorf("decode published site: %w", err)
	}
	s.Preview = false
	// A json:"-" field is never filled by Unmarshal, so the raw pages document is read on its own.
	var extra struct {
		Pages json.RawMessage `json:"pages"`
	}
	if err := json.Unmarshal(payload, &extra); err != nil {
		return Site{}, fmt.Errorf("decode published site pages: %w", err)
	}
	if string(extra.Pages) != "null" {
		s.Pages = extra.Pages
	}
	if s.Redirects == nil {
		s.Redirects = []Redirect{}
	}
	// Anything this store does not know, a site published before the switch included, is today's store.
	if s.Design != DesignTeam && s.Design != DesignEveryone {
		s.Design = DesignCurrent
	}
	if s.Theme.Accent != AccentInk {
		s.Theme.Accent = AccentRed
	}
	if s.Season.Look == "" {
		s.Season.Look = SeasonOff
	}
	if s.Footer.Columns == nil {
		s.Footer.Columns = []FooterColumn{}
	}
	if s.Footer.Social == nil {
		s.Footer.Social = []SocialLink{}
	}
	if s.Women.State != WomenTeam && s.Women.State != WomenEveryone {
		s.Women.State = WomenOff
	}
	if s.Women.Wall != WallStill {
		s.Women.Wall = WallMoving
	}
	s.Nav, s.Women.Nav = shown(s.Nav), shown(s.Women.Nav)
	// A bar switched off in Mission Control, or one with no words, is left out.
	if a := s.Announcement; a != nil && (a.Hidden || strings.TrimSpace(a.Text) == "") {
		s.Announcement = nil
	}
	// Links switched off in Mission Control are left out, and so is a column whose links are all switched off.
	columns := make([]FooterColumn, 0, len(s.Footer.Columns))
	for _, c := range s.Footer.Columns {
		links := shown(c.Links)
		if len(links) == 0 && len(c.Links) > 0 {
			continue
		}
		c.Links = links
		columns = append(columns, c)
	}
	s.Footer.Columns = columns
	return s, nil
}

// shown leaves out the links switched off in Mission Control. Never null.
func shown(links []Link) []Link {
	out := make([]Link, 0, len(links))
	for _, l := range links {
		if !l.Hidden {
			out = append(out, l)
		}
	}
	return out
}

// Fallback serves First, and Second only when First has nothing published. Used in development so local work
// shows what was published there, and the preview before anything is.
type Fallback struct{ First, Second Source }

// Site tries First, then Second.
func (f Fallback) Site(ctx context.Context) (Site, error) {
	s, err := f.First.Site(ctx)
	if errors.Is(err, ErrNotPublished) {
		return f.Second.Site(ctx)
	}
	return s, err
}

// PickSource chooses where the site comes from: the database outside development, the database with the preview
// behind it in development, the preview alone in development without a database, and nothing elsewhere.
func PickSource(dev bool, q Reader) (Source, error) {
	switch {
	case q != nil && !dev:
		return PGSource{Q: q}, nil
	case q == nil && !dev:
		return Unpublished{}, nil
	}
	preview, err := NewDevPreview()
	if err != nil {
		return nil, err
	}
	if q == nil {
		return preview, nil
	}
	return Fallback{First: PGSource{Q: q}, Second: preview}, nil
}
