package messages

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
)

// runBudget keeps one run inside Mission Control's wait for an answer; its worker calls again while More is true.
const runBudget = 3500 * time.Millisecond

// unsubPerMin is the limit on unsubscribing by one link. It is per link, not per network: mail apps send one click
// unsubscribes from a few shared addresses, and a link cannot be guessed (32 random bytes). Opening the page is not
// limited per link (it changes nothing, and mail scanners open links several times); the store's general limit per
// network covers both.
const unsubPerMin = 10

// tokenPattern is the shape of an unsubscribe token (32 random bytes, base64url).
var tokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// Handler answers Mission Control's send runs and the shoppers' unsubscribe links.
type Handler struct {
	Service *Service
	Keys    internalcall.Keys
}

// InternalRoutes registers POST /messages/run under /internal/v1: one send run, answering what it did.
func InternalRoutes(r chi.Router, h *Handler) { r.Post("/messages/run", h.run) }

// Routes registers the unsubscribe link under /v1: GET says what it is for, POST (the page's button, or a mail
// app's one click under RFC 8058) turns it off.
func Routes(r chi.Router, h *Handler) {
	perLink := httpapi.RateLimitBy(unsubPerMin, func(r *http.Request) string { return r.URL.Path })
	r.Get("/unsubscribe/{token}", h.info)
	r.With(perLink).Post("/unsubscribe/{token}", h.unsubscribe)
}

func (h *Handler) run(w http.ResponseWriter, r *http.Request) {
	if !h.Keys.Signed(w, r, 1024, time.Now()) {
		return
	}
	// The run finishes what it claimed even if Mission Control stops waiting.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), runBudget+time.Second)
	defer cancel()
	out, err := h.Service.Run(ctx, runBudget)
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) info(w http.ResponseWriter, r *http.Request) {
	token, ok := tokenOf(w, r)
	if !ok {
		return
	}
	out, err := h.Service.UnsubscribeInfo(r.Context(), token)
	answer(w, r, out, err)
}

func (h *Handler) unsubscribe(w http.ResponseWriter, r *http.Request) {
	token, ok := tokenOf(w, r)
	if !ok {
		return
	}
	// The body (List-Unsubscribe=One-Click, or nothing from the page) carries nothing we need: the token says it all.
	out, err := h.Service.Unsubscribe(r.Context(), token)
	answer(w, r, out, err)
}

func tokenOf(w http.ResponseWriter, r *http.Request) (string, bool) {
	t := chi.URLParam(r, "token")
	if !tokenPattern.MatchString(t) {
		notFound(w, r)
		return "", false
	}
	return t, true
}

func answer(w http.ResponseWriter, r *http.Request, out Unsub, err error) {
	switch {
	case errors.Is(err, ErrNoLink):
		notFound(w, r)
	case err != nil:
		httpapi.Internal(w, r, err)
	default:
		httpapi.JSON(w, http.StatusOK, out)
	}
}

func notFound(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusNotFound, "LINK_NOT_FOUND", "This link is not one we know. It may have been cut short.", nil)
}
