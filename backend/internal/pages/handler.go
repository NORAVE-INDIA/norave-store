package pages

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/site"
)

// Summary is a page in the list: enough for the sitemap, menus and the Journal, without its sections.
type Summary struct {
	ID    string `json:"id"`
	Slug  string `json:"slug"`
	Title string `json:"title"`
	SEO   SEO    `json:"seo"`
	Story *Story `json:"story,omitempty"`
	// Changed is the last day the page says it changed (YYYY-MM-DD), empty when it says none.
	Changed string `json:"changed,omitempty"`
}

// changedOn is the latest day a page names itself: a story's date or a document's "Last updated".
func changedOn(p Page) string {
	day := ""
	if p.Story != nil {
		day = p.Story.Date
	}
	for _, s := range p.Sections {
		day = max(day, s.Updated)
	}
	return day
}

// Routes registers GET /home, /pages and /pages/{slug}. They read the same cached site as GET /site (one key, one
// tag), so a publish clears them together. cache may be nil. mediaBase is the media host photos must come from.
func Routes(r chi.Router, src site.Source, cache *readcache.Cache, mediaBase string) {
	load := func(w http.ResponseWriter, r *http.Request) (Doc, bool) {
		s, err := readcache.Load(r.Context(), cache, readcache.SiteKey, readcache.Fixed[site.Site](readcache.SiteTag), readcache.DefaultTTL, src.Site)
		switch {
		case errors.Is(err, site.ErrNotPublished):
			httpapi.Error(w, r, http.StatusNotFound, "SITE_NOT_PUBLISHED", "The store has not been published yet.", nil)
			return Doc{}, false
		case err != nil:
			httpapi.Internal(w, r, err)
			return Doc{}, false
		}
		if s.Preview {
			w.Header().Set("Cache-Control", "no-store")
		} else {
			w.Header().Set("Cache-Control", site.PublishedCacheControl)
		}
		return Decode(s.Pages, mediaBase), true
	}
	r.Get("/home", func(w http.ResponseWriter, r *http.Request) {
		if d, ok := load(w, r); ok {
			httpapi.JSON(w, http.StatusOK, d.Home)
		}
	})
	r.Get("/pages", func(w http.ResponseWriter, r *http.Request) {
		d, ok := load(w, r)
		if !ok {
			return
		}
		list := make([]Summary, 0, len(d.List))
		for _, p := range d.List {
			list = append(list, Summary{ID: p.ID, Slug: p.Slug, Title: p.Title, SEO: p.SEO, Story: p.Story, Changed: changedOn(p)})
		}
		httpapi.JSON(w, http.StatusOK, struct {
			Pages []Summary `json:"pages"`
		}{list})
	})
	r.Get("/pages/{slug}", func(w http.ResponseWriter, r *http.Request) {
		d, ok := load(w, r)
		if !ok {
			return
		}
		slug := chi.URLParam(r, "slug")
		for _, p := range d.List {
			if p.Slug == slug {
				httpapi.JSON(w, http.StatusOK, p)
				return
			}
		}
		httpapi.Error(w, r, http.StatusNotFound, "PAGE_NOT_FOUND", "That page does not exist.", nil)
	})
}
