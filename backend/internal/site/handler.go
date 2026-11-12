package site

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// ErrNotPublished means Mission Control has not published the site yet.
var ErrNotPublished = errors.New("site not published")

// Source returns the current published site.
type Source interface {
	Site(ctx context.Context) (Site, error)
}

//go:embed devpreview.json
var devPreviewJSON []byte

// DevPreview serves placeholder content for local development only, so the
// shell can be built and checked before Mission Control publishes anything.
type DevPreview struct{ site Site }

// NewDevPreview parses the embedded preview.
func NewDevPreview() (*DevPreview, error) {
	dec := json.NewDecoder(bytes.NewReader(devPreviewJSON))
	dec.DisallowUnknownFields()
	var s Site
	if err := dec.Decode(&s); err != nil {
		return nil, fmt.Errorf("parse dev preview: %w", err)
	}
	s.Preview = true
	return &DevPreview{site: s}, nil
}

// Site returns the preview.
func (d *DevPreview) Site(context.Context) (Site, error) { return d.site, nil }

// Unpublished is the source outside development when there is no database: nothing to show.
type Unpublished struct{}

// Site always reports that nothing is published.
func (Unpublished) Site(context.Context) (Site, error) { return Site{}, ErrNotPublished }

// PublishedCacheControl lets a browser or the website keep the published site for 5 seconds only, so a change
// shows quickly. The server side copy is cleared by Mission Control's change notice.
const PublishedCacheControl = "public, max-age=5"

// Routes registers GET /site. cache may be nil (no caching).
func Routes(r chi.Router, src Source, cache *readcache.Cache) {
	r.Get("/site", func(w http.ResponseWriter, r *http.Request) {
		s, err := readcache.Load(r.Context(), cache, readcache.SiteKey, readcache.Fixed[Site](readcache.SiteTag), readcache.DefaultTTL, src.Site)
		switch {
		case errors.Is(err, ErrNotPublished):
			httpapi.Error(w, r, http.StatusNotFound, "SITE_NOT_PUBLISHED", "The store has not been published yet.", nil)
			return
		case err != nil:
			httpapi.Internal(w, r, err)
			return
		}
		if s.Preview {
			w.Header().Set("Cache-Control", "no-store")
		} else {
			w.Header().Set("Cache-Control", PublishedCacheControl)
		}
		httpapi.JSON(w, http.StatusOK, s)
	})
}
