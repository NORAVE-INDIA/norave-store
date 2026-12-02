package visits

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// MaxBodyBytes is the largest batch accepted.
const MaxBodyBytes = 16 << 10

// eventsPerNetworkMinute is how many batches one network may send a minute. One shopper's page sends up to about
// 15 (a flush every 4 seconds plus leaving pages), so this leaves room for four busy shoppers on one network.
const eventsPerNetworkMinute = 60

// Handler answers POST /v1/events and POST /v1/team-devices/check.
type Handler struct{ Service *Service }

// Routes registers both endpoints under /v1.
func Routes(r chi.Router, h *Handler) {
	// Each batch holds up to 50 events, so the general limit alone lets one script store 6,000 rows a minute.
	// This halves it; the hourly clean up removes raw events after six months.
	// shortcut: keyed per network, so many shoppers behind one mobile network address share it; if Live ever
	// misses real visits, raise this or key it on the visit.
	r.With(httpapi.RateLimitNetwork(eventsPerNetworkMinute)).Post("/events", h.events)
	r.Post("/team-devices/check", h.teamCheck)
}

type visitBody struct {
	Visit string `json:"visit"`
}

func (h *Handler) events(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	var req Request
	if err := dec.Decode(&req); err != nil {
		var tooBig *http.MaxBytesError
		switch {
		case errors.As(err, &tooBig):
			httpapi.Error(w, r, http.StatusRequestEntityTooLarge, "BODY_TOO_LARGE", "The request is too large.", nil)
		case errors.Is(err, io.EOF):
			httpapi.Error(w, r, http.StatusBadRequest, "BODY_REQUIRED", "The request body is empty.", nil)
		default:
			httpapi.Error(w, r, http.StatusBadRequest, "BAD_JSON", "The request body is not valid JSON for this endpoint.", nil)
		}
		return
	}
	if dec.More() {
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_JSON", "The request body has extra data after the JSON.", nil)
		return
	}
	if len(req.Events) > MaxEvents {
		httpapi.Error(w, r, http.StatusBadRequest, "TOO_MANY_EVENTS", "A batch holds at most 50 events.", nil)
		return
	}
	if !ValidDay(req.Visit.Day) {
		httpapi.Error(w, r, http.StatusBadRequest, "VALIDATION", "The day number is missing or not valid.",
			map[string]string{"visit.day": "This is required."})
		return
	}
	id, status, err := h.Service.Record(r.Context(), req)
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	if status == Ignored {
		httpapi.JSON(w, http.StatusAccepted, visitBody{Visit: ""})
		return
	}
	httpapi.JSON(w, http.StatusOK, visitBody{Visit: id})
}

type teamCheckBody struct {
	Label string `json:"label"`
	Sig   string `json:"sig"`
}

func (h *Handler) teamCheck(w http.ResponseWriter, r *http.Request) {
	var body teamCheckBody
	if !httpapi.Decode(w, r, &body) {
		return
	}
	key, set, err := h.Service.TeamKeyState(r.Context())
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	if !set {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "TEAM_KEY_MISSING", "Do not count links are not set up yet.", nil)
		return
	}
	if !ValidTeam(key, body.Label, body.Sig) {
		httpapi.Error(w, r, http.StatusForbidden, "TEAM_LINK_INVALID", "This link is not valid.", nil)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
