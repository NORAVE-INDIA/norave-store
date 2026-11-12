package internalcall

import (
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

// Handler answers POST /internal/v1/events.
type Handler struct {
	Keys  Keys
	Store Recorder
	// Now is the clock; nil means time.Now. Tests set it.
	Now func() time.Time
}

// Routes registers POST /events. Mount it under /internal/v1.
func Routes(r chi.Router, h *Handler) { r.Post("/events", h.events) }

type acceptedBody struct {
	Received  bool `json:"received"`
	Duplicate bool `json:"duplicate"`
	Purged    int  `json:"purged"`
}

type duplicateBody struct {
	Received  bool `json:"received"`
	Duplicate bool `json:"duplicate"`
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
	switch out {
	case Replay:
		refuse(w, r, ReasonReplay)
	case Duplicate:
		httpapi.JSON(w, http.StatusOK, duplicateBody{Received: true, Duplicate: true})
	default:
		// Nothing is cached yet (S5c adds the real purge), so this only records and logs.
		slog.InfoContext(r.Context(), "Store told about a change", "event", ev.Event, "entity", ev.Entity, "tags", ev.Tags)
		httpapi.JSON(w, http.StatusOK, acceptedBody{Received: true})
	}
}

// refuse answers the one 401 for every cause. The real reason is only logged.
func refuse(w http.ResponseWriter, r *http.Request, reason Reason) {
	slog.WarnContext(r.Context(), "Internal call refused", "reason", string(reason))
	httpapi.Error(w, r, http.StatusUnauthorized, "INVALID_SIGNATURE", "Not allowed.", nil)
}

func tooLarge(w http.ResponseWriter, r *http.Request) {
	httpapi.Error(w, r, http.StatusRequestEntityTooLarge, "TOO_LARGE", "The request is too large.", nil)
}
