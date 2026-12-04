package bag

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// KeyHeader carries the bag key from the website's server. The browser never sends it here: the Worker refuses
// /v1/bag from the internet, and the website reads the key from its own HttpOnly cookie.
const KeyHeader = "X-Norave-Bag-Key"

// SessionHeader carries a signed in shopper's session token from the website's server (the account routes use the
// same header). With it the bag is the account's.
const SessionHeader = "X-Norave-Session"

// MaxBodyBytes is the largest bag request accepted.
const MaxBodyBytes = 2 << 10

// changesPerMinute is the limit per shopper on changing a bag, and readsPerMinute on reading it (each per /64 for
// IPv6, each its own allowance, so browsing never uses up the changes).
const (
	changesPerMinute = 60
	codesPerMinute   = 5
	readsPerMinute   = 120
)

// Handler answers the bag routes under /v1/bag.
// Handler serves the bag. Codes is nil where codes are not read (tests); the bag then shows no saving.
type Handler struct {
	Service *Service
	Codes   CodeStore
}

// Routes registers the bag routes under /v1.
func Routes(r chi.Router, h *Handler) {
	r.Route("/bag", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/", h.get)
		// The shopper's code on one product page (Phase 7): read only while the browser holds a code.
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/code/piece/{slug}", h.pieceCode)
		r.Group(func(r chi.Router) {
			r.Use(httpapi.RateLimitNetwork(changesPerMinute))
			r.Post("/lines", h.add)
			// A redeem code typed by the shopper (Phase 7): 5 a minute from one network, 30 wrong a day.
			r.With(httpapi.RateLimitNetwork(codesPerMinute)).Post("/code", h.tryCode)
			r.Patch("/lines/{id}", h.set)
			r.Delete("/lines/{id}", h.remove)
		})
	})
}

type addBody struct {
	Variant  string `json:"variant" validate:"required,max=40"`
	Quantity int    `json:"quantity" validate:"min=1,max=10"`
	Visit    string `json:"visit" validate:"max=40"`
}

type setBody struct {
	Quantity int    `json:"quantity" validate:"min=1,max=10"`
	Visit    string `json:"visit" validate:"max=40"`
}

type removeBody struct {
	Visit string `json:"visit" validate:"max=40"`
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	b, err := h.Service.Get(r.Context(), Change{Key: r.Header.Get(KeyHeader), Session: r.Header.Get(SessionHeader)})
	answer(w, r, h.withCode(r, b), err)
}

func (h *Handler) add(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in addBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	b, err := h.Service.Add(r.Context(), Change{Key: r.Header.Get(KeyHeader), Visit: in.Visit, Session: r.Header.Get(SessionHeader)}, in.Variant, in.Quantity)
	answer(w, r, h.withCode(r, b), err)
}

func (h *Handler) set(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in setBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	b, err := h.Service.SetQuantity(r.Context(), Change{Key: r.Header.Get(KeyHeader), Visit: in.Visit, Session: r.Header.Get(SessionHeader)}, chi.URLParam(r, "id"), in.Quantity)
	answer(w, r, h.withCode(r, b), err)
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in removeBody
	if r.ContentLength != 0 && !httpapi.Decode(w, r, &in) {
		return
	}
	b, err := h.Service.Remove(r.Context(), Change{Key: r.Header.Get(KeyHeader), Visit: in.Visit, Session: r.Header.Get(SessionHeader)}, chi.URLParam(r, "id"))
	answer(w, r, h.withCode(r, b), err)
}

func answer(w http.ResponseWriter, r *http.Request, b Bag, err error) {
	switch {
	case errors.Is(err, ErrBadRequest):
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "Something in that was not right.", nil)
	case errors.Is(err, ErrNotAvailable):
		httpapi.Error(w, r, http.StatusConflict, "NOT_AVAILABLE", "This piece cannot be added to the bag right now.", nil)
	case errors.Is(err, ErrBatchFull):
		httpapi.Error(w, r, http.StatusConflict, "BATCH_FULL", "Every piece of this batch is reserved.", nil)
	case errors.Is(err, ErrBatchClosed):
		httpapi.Error(w, r, http.StatusConflict, "BATCH_CLOSED", "Reservations for this piece are closed for now.", nil)
	case errors.Is(err, ErrSoldOut):
		httpapi.Error(w, r, http.StatusConflict, "SOLD_OUT", "This size has just sold out.", nil)
	case errors.Is(err, ErrNoMore):
		httpapi.Error(w, r, http.StatusConflict, "NO_MORE", "Your bag already holds all that is left of this size.", nil)
	case errors.Is(err, ErrFull):
		httpapi.Error(w, r, http.StatusConflict, "BAG_FULL", "Your bag holds 20 different pieces at most.", nil)
	case errors.Is(err, ErrNotFound):
		httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "That is not in your bag any more.", nil)
	case err != nil:
		httpapi.Internal(w, r, err)
	default:
		w.Header().Set("Cache-Control", "no-store")
		httpapi.JSON(w, http.StatusOK, b)
	}
}
