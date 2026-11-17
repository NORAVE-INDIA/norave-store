package account

import (
	"encoding/hex"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// SessionHeader carries the shopper's session token from the website's server. The browser never sends it here:
// the Worker refuses /v1/account from the internet, and the website reads the token from its own HttpOnly cookie.
const SessionHeader = "X-Norave-Session"

// MaxBodyBytes is the largest account request accepted.
const MaxBodyBytes = 4 << 10

// Limits. Starting and finishing a sign in are each limited per shopper's network. The signed in routes are limited
// per session, with a wide cap per network on top, so shoppers sharing one mobile address never look signed out.
const (
	signInPerMinute         = 10
	accountPerSession       = 60
	accountPerNetworkMinute = 600
	maxAgentChars           = 512
)

// sessionKey keys the signed in routes' limit on the session the request carries, never the token itself.
func sessionKey(r *http.Request) string {
	t := r.Header.Get(SessionHeader)
	if !tokenRe.MatchString(t) {
		return "no-session"
	}
	return "s:" + hex.EncodeToString(HashToken(t)[:12])
}

// Handler answers the account routes under /v1/account.
type Handler struct{ Service *Service }

// Routes registers the account routes under /v1.
func Routes(r chi.Router, h *Handler) {
	r.Route("/account", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(accountPerNetworkMinute)).Get("/status", h.status)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/google/start", h.start)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/google/finish", h.finish)
		r.Group(func(r chi.Router) {
			r.Use(httpapi.RateLimitNetwork(accountPerNetworkMinute), httpapi.RateLimitBy(accountPerSession, sessionKey))
			r.Get("/me", h.me)
			r.Patch("/me", h.update)
			r.Delete("/me", h.remove)
			r.Get("/devices", h.devices)
			r.Post("/sign-out", h.signOut)
		})
	})
}

type startBody struct {
	Next string `json:"next" validate:"max=1000"`
}

type finishBody struct {
	Flow  string `json:"flow" validate:"required,max=64"`
	Code  string `json:"code" validate:"required,max=1024"`
	State string `json:"state" validate:"required,max=128"`
	Agent string `json:"agent"` // cut to maxAgentChars, never refused: some app browsers send very long ones
	Visit string `json:"visit" validate:"max=40"`
}

type updateBody struct {
	Name        *string `json:"name" validate:"omitempty,max=200"`
	BatchEmails *bool   `json:"batch_emails"`
}

type signOutBody struct {
	Device     string `json:"device" validate:"max=40"`
	Everywhere bool   `json:"everywhere"`
	Visit      string `json:"visit" validate:"max=40"`
}

type deleteBody struct {
	Email string `json:"email" validate:"max=320"`
	Visit string `json:"visit" validate:"max=40"`
}

func noStore(w http.ResponseWriter) { w.Header().Set("Cache-Control", "no-store") }

func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	httpapi.JSON(w, http.StatusOK, map[string]bool{"enabled": h.Service.Enabled(r.Context())})
}

func (h *Handler) start(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in startBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.Start(r.Context(), in.Next)
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) finish(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in finishBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	agent := in.Agent
	if len(agent) > maxAgentChars {
		agent = agent[:maxAgentChars]
	}
	out, err := h.Service.Finish(r.Context(), FinishIn{FlowSecret: in.Flow, Code: in.Code, State: in.State,
		OldToken: r.Header.Get(SessionHeader), UserAgent: agent, Visit: in.Visit})
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	me, err := h.Service.Me(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, me)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in updateBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	me, err := h.Service.Update(r.Context(), r.Header.Get(SessionHeader), in.Name, in.BatchEmails)
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, me)
}

func (h *Handler) devices(w http.ResponseWriter, r *http.Request) {
	list, err := h.Service.Devices(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]any{"devices": list})
}

func (h *Handler) signOut(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in signOutBody
	if r.ContentLength != 0 && !httpapi.Decode(w, r, &in) {
		return
	}
	n, err := h.Service.SignOut(r.Context(), r.Header.Get(SessionHeader), in.Device, in.Everywhere, in.Visit)
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]int{"ended": n})
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in deleteBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if err := h.Service.Delete(r.Context(), r.Header.Get(SessionHeader), in.Email, in.Visit); err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// fail answers a refusal in plain words. Anything unexpected is logged and answered as our own fault.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	noStore(w)
	switch {
	case errors.Is(err, ErrOff):
		httpapi.Error(w, r, http.StatusServiceUnavailable, "SIGN_IN_OFF", "Signing in is not open yet.", nil)
	case errors.Is(err, ErrBadRequest):
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "Something in that was not right.", nil)
	case errors.Is(err, ErrFlowGone):
		httpapi.Error(w, r, http.StatusBadRequest, "SIGN_IN_EXPIRED", "That sign in took too long or was opened twice. Please try again.", nil)
	case errors.Is(err, ErrGoogle):
		httpapi.Error(w, r, http.StatusBadGateway, "GOOGLE_UNAVAILABLE", "Google did not answer just now. Please try again.", nil)
	case errors.Is(err, ErrUnverified):
		httpapi.Error(w, r, http.StatusForbidden, "EMAIL_NOT_VERIFIED", "Google has not confirmed this email yet, so it cannot be used to sign in.", nil)
	case errors.Is(err, ErrBlocked):
		httpapi.Error(w, r, http.StatusForbidden, "SIGN_IN_BLOCKED", "This account cannot sign in. Please write to us from the contact page.", nil)
	case errors.Is(err, ErrEmailTaken):
		httpapi.Error(w, r, http.StatusConflict, "EMAIL_TAKEN", "This email is already used by another Google account here. Please write to us from the contact page.", nil)
	case errors.Is(err, ErrSignedOut):
		httpapi.Error(w, r, http.StatusUnauthorized, "SIGNED_OUT", "You are signed out.", nil)
	case errors.Is(err, ErrWrongEmail):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "WRONG_EMAIL", "That is not this account's email. Type it exactly as shown to delete the account.", nil)
	case errors.Is(err, ErrHasOrders):
		httpapi.Error(w, r, http.StatusConflict, "HAS_ORDERS", "Your account has orders, so please write to us to remove it.", nil)
	default:
		httpapi.Internal(w, r, err)
	}
}
