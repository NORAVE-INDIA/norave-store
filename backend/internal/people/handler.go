package people

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// SessionHeader carries a signed in shopper's session token from the website's server, as on the bag and account
// routes. With it, a join with nothing typed uses the account.
const SessionHeader = "X-Norave-Session"

// MaxBodyBytes is the largest join request accepted.
const MaxBodyBytes = 4 << 10

// joinsPerMinute is the limit per address on joining (per /64 for IPv6), tighter than the general one.
const joinsPerMinute = 20

// Handler answers POST /v1/notify.
type Handler struct{ Service *Service }

// Routes registers the join endpoint under /v1 with its own tighter rate limit.
func Routes(r chi.Router, h *Handler) {
	r.With(httpapi.RateLimitNetwork(joinsPerMinute)).Post("/notify", h.notify)
}

type body struct {
	List     ListRef `json:"list" validate:"required"`
	Contact  string  `json:"contact" validate:"max=300"`
	Token    string  `json:"token" validate:"max=100"`
	Visit    string  `json:"visit" validate:"max=40"`
	Visitor  string  `json:"visitor" validate:"max=80"`
	Consent  string  `json:"consent" validate:"omitempty,oneof=all day"`
	Honeypot string  `json:"nv_hp_x" validate:"max=300"`
	// BatchEmails: a signed in shopper also asked for every new batch (S8b-3).
	BatchEmails bool `json:"batch_emails"`
	// The words the form showed, and those beside the batch box when ticked, kept in the choice record (Phase 6a).
	Words    string `json:"words" validate:"max=1000"`
	BoxWords string `json:"box_words" validate:"max=1000"`
	// Offers: a signup form's offers box was ticked, with the words beside it (step 15g).
	Offers      bool   `json:"offers"`
	OffersWords string `json:"offers_words" validate:"max=1000"`
}

func (h *Handler) notify(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var b body
	if !httpapi.Decode(w, r, &b) {
		return
	}
	req := Request{List: b.List, Contact: b.Contact, Token: b.Token, Visit: b.Visit, Visitor: b.Visitor, Consent: b.Consent,
		Honeypot: b.Honeypot, Session: r.Header.Get(SessionHeader), BatchEmails: b.BatchEmails,
		Words: b.Words, BoxWords: b.BoxWords, Offers: b.Offers, OffersWords: b.OffersWords}
	res, err := h.Service.Join(r.Context(), req)
	switch {
	case errors.Is(err, ErrBadContact):
		httpapi.Error(w, r, http.StatusBadRequest, "VALIDATION", "Please check the highlighted fields.",
			map[string]string{"contact": ContactMessage})
	case errors.Is(err, ErrContactNeeded):
		httpapi.Error(w, r, http.StatusUnauthorized, "CONTACT_NEEDED", "Please enter your mobile number or email.", nil)
	case errors.Is(err, ErrListNotFound):
		httpapi.Error(w, r, http.StatusNotFound, "LIST_NOT_FOUND", "We could not find that list.", nil)
	case errors.Is(err, ErrListClosed):
		httpapi.Error(w, r, http.StatusConflict, "LIST_CLOSED", "This is open now, so there is no list to join.", nil)
	case err != nil:
		httpapi.Internal(w, r, err)
	case !res.Saved:
		httpapi.JSON(w, http.StatusAccepted, Result{})
	default:
		w.Header().Set("Cache-Control", "no-store")
		httpapi.JSON(w, http.StatusOK, res)
	}
}
