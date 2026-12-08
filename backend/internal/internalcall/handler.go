package internalcall

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// MaxBodyBytes is the largest change notice accepted.
const MaxBodyBytes = 64 << 10

// Purger clears cached reads by tag. *readcache.Cache satisfies it.
type Purger interface {
	PurgeTags(tags []string) int
}

// Handler answers POST /internal/v1/events.
type Handler struct {
	Keys  Keys
	Store Recorder
	// Cache is cleared by the event's tags; nil means nothing is cached.
	Cache Purger
	// Now is the clock; nil means time.Now. Tests set it.
	Now func() time.Time
	// Hourly runs the store's hourly clean up when a store.hourly notice arrives; nil means it is not set up.
	Hourly func(ctx context.Context) error
	// Order sends the shopper's email for an order Mission Control moved (event "order.shipped" and the like, the
	// order's id); nil means order emails are not set up. A repeat of the same notice sends nothing.
	Order func(ctx context.Context, event, orderID string)
}

// hourlyBudget keeps the clean up inside Mission Control's 5 second wait for an answer. Whatever is left is done
// next hour.
const hourlyBudget = 4 * time.Second

// Routes registers POST /events. Mount it under /internal/v1.
func Routes(r chi.Router, h *Handler) { r.Post("/events", h.events) }

type acceptedBody struct {
	Received  bool `json:"received"`
	Duplicate bool `json:"duplicate"`
	Purged    int  `json:"purged"`
}

func (h *Handler) events(w http.ResponseWriter, r *http.Request) {
	if len(h.Keys) == 0 || h.Store == nil {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "INTERNAL_NOT_CONFIGURED", "Internal calls are not set up on this server.", nil)
		return
	}

	// 1. Body size, before any signature work.
	if r.ContentLength > MaxBodyBytes {
		tooLarge(w, r)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	if err != nil {
		var big *http.MaxBytesError
		if errors.As(err, &big) {
			tooLarge(w, r)
			return
		}
		refuse(w, r, ReasonBadSignature)
		return
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		httpapi.Error(w, r, http.StatusUnsupportedMediaType, "UNSUPPORTED_MEDIA_TYPE", "Send application/json.", nil)
		return
	}

	// 2. Headers, key, clock window, signature.
	now := time.Now()
	if h.Now != nil {
		now = h.Now()
	}
	v, reason := h.Keys.Check(r.Method, r.URL.Path, r.URL.RawQuery, r.Header, body, now)
	if reason != ReasonOK {
		refuse(w, r, reason)
		return
	}

	// 3. The signed body must match the schema, and the header names the same event.
	ev, err := ParseEvent(body)
	if err != nil || ev.EventID != v.EventID {
		httpapi.Error(w, r, http.StatusBadRequest, "VALIDATION", "The change notice is not valid.", nil)
		return
	}

	// 4. Only now is the nonce stored.
	out, err := h.Store.Record(r.Context(), v, ev)
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	if out == Replay {
		refuse(w, r, ReasonReplay)
		return
	}
	// The hourly clean up runs here, inside the request, because the server gets no time between requests. It is
	// best effort: a step that fails or runs out of time is logged and done next hour, and the answer is still 200,
	// so Mission Control never piles up retries or marks the notice dead.
	if ev.Event == EventStoreHourly && h.Hourly != nil {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), hourlyBudget)
		err := h.Hourly(ctx)
		cancel()
		if err != nil {
			slog.WarnContext(r.Context(), "Store hourly clean up not finished, the rest is done next hour", "err", err)
		} else {
			slog.InfoContext(r.Context(), "Store hourly clean up done")
		}
	}
	if ev.Entity == "order" && out != Duplicate && h.Order != nil {
		h.Order(r.Context(), ev.Event, ev.EntityID)
	}
	// A repeat is purged again too: a retry may reach another or a restarted instance, and purging twice is harmless.
	purged := 0
	if h.Cache != nil {
		purged = h.Cache.PurgeTags(ev.Tags)
	}
	slog.InfoContext(r.Context(), "Store cache cleared", "event", ev.Event, "tags", ev.Tags, "entries_removed", purged)
	httpapi.JSON(w, http.StatusOK, acceptedBody{Received: true, Duplicate: out == Duplicate, Purged: purged})
}

// Signed lets in only a call Mission Control signed to a route of its own (not /events, whose notices also carry a
// nonce kept once), and puts the body back for the handler to read. It answers false after writing the refusal.
func (k Keys) Signed(w http.ResponseWriter, r *http.Request, maxBody int64, now time.Time) bool {
	if len(k) == 0 {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "INTERNAL_NOT_CONFIGURED", "Internal calls are not set up on this server.", nil)
		return false
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		tooLarge(w, r)
		return false
	}
	if _, reason := k.Check(r.Method, r.URL.Path, r.URL.RawQuery, r.Header, body, now); reason != ReasonOK {
		refuse(w, r, reason)
		return false
	}
	r.Body = io.NopCloser(bytes.NewReader(body))
	return true
}

// refuse answers the one 401 for every cause. The real reason is only logged.
func refuse(w http.ResponseWriter, r *http.Request, reason Reason) {
	slog.WarnContext(r.Context(), "Internal call refused", "reason", string(reason))
	httpapi.Error(w, r, http.StatusUnauthorized, "INVALID_SIGNATURE", "Not allowed.", nil)
}

func tooLarge(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusRequestEntityTooLarge, "TOO_LARGE", "The request is too large.", nil)
}
