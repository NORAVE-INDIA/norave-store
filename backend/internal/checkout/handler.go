package checkout

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"math"
	"mime"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

// SessionHeader carries the signed in shopper's session token from the website's server, as for the bag.
const SessionHeader = "X-Norave-Session"

const (
	maxBody        = 4 << 10
	maxWebhookBody = 256 << 10
	// paysPerMinute bounds Pay, the window's return and the test window per shopper network.
	paysPerMinute   = 20
	readsPerMinute  = 60
	tracksPerMinute = 10
)

// Handler answers checkout under /v1 and Mission Control's refunds under /internal/v1.
type Handler struct {
	Service *Service
	// Keys are Mission Control's signing keys for the refund route.
	Keys internalcall.Keys
	Now  func() time.Time
	// Book serves saved addresses and the shopper's orders; nil leaves those routes out.
	Book *Book
}

// Routes registers the shopper routes under /v1.
func Routes(r chi.Router, h *Handler) {
	r.Route("/checkout", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/", h.start)
		r.Group(func(r chi.Router) {
			r.Use(httpapi.RateLimitNetwork(paysPerMinute))
			r.Post("/pay", h.pay)
			r.Post("/confirm", h.confirm)
			r.Post("/simulate", h.simulate)
		})
	})
	if h.Book == nil {
		return
	}
	r.Route("/addresses", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/", h.addresses)
		r.Group(func(r chi.Router) {
			r.Use(httpapi.RateLimitNetwork(paysPerMinute))
			r.Post("/", h.saveAddress)
			r.Delete("/{id}", h.deleteAddress)
		})
	})
	r.Route("/orders", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/", h.orders)
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/{number}", h.order)
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/{number}/invoice", h.invoice)
		// Track your order needs only a number and an email, so guessing is kept slow.
		r.With(httpapi.RateLimitNetwork(tracksPerMinute)).Post("/track", h.track)
		// The link in the On its way email: the order's own random key opens its progress without signing in.
		r.With(httpapi.RateLimitNetwork(tracksPerMinute)).Get("/track/{number}", h.trackByLink)
	})
}

func (h *Handler) addresses(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.Addresses(r.Context(), token(r))
	answer(w, r, out, err)
}

func (h *Handler) saveAddress(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in AddressInput
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.SaveAddress(r.Context(), token(r), in)
	answer(w, r, out, err)
}

func (h *Handler) deleteAddress(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.DeleteAddress(r.Context(), token(r), chi.URLParam(r, "id"))
	answer(w, r, out, err)
}

func (h *Handler) orders(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.Orders(r.Context(), token(r))
	answer(w, r, map[string]any{"orders": out}, err)
}

func (h *Handler) order(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.Order(r.Context(), token(r), chi.URLParam(r, "number"))
	answer(w, r, out, err)
}

// invoice sends the shopper's own tax invoice as a PDF to save (13c-3). It is private: never cached on the way.
func (h *Handler) invoice(w http.ResponseWriter, r *http.Request) {
	f, err := h.Book.Invoice(r.Context(), token(r), chi.URLParam(r, "number"))
	if err != nil {
		answer(w, r, nil, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": f.FileName()}))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Length", strconv.Itoa(len(f.PDF)))
	_, _ = w.Write(f.PDF)
}

func (h *Handler) track(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in TrackRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.Track(r.Context(), in)
	if errors.Is(err, ErrNotFound) {
		httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "We could not find an order with that number and email.", nil)
		return
	}
	answer(w, r, out, err)
}

func (h *Handler) trackByLink(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.TrackByLink(r.Context(), chi.URLParam(r, "number"), r.URL.Query().Get("k"))
	if errors.Is(err, ErrNotFound) {
		httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "This tracking link does not open an order. Track your order with its number and email instead.", nil)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	answer(w, r, out, err)
}

// HookRoutes registers Razorpay's webhook under /hooks/v1. Razorpay calls the API straight, not through the
// website, so this path skips the origin lock; the signature over the body is what lets a call in.
func HookRoutes(r chi.Router, h *Handler) {
	r.Post("/razorpay", h.webhook)
}

// InternalRoutes registers Mission Control's Cancel and refund under /internal/v1.
func InternalRoutes(r chi.Router, h *Handler) {
	r.Post("/orders/{id}/refund", h.refund)
}

func token(r *http.Request) string { return r.Header.Get(SessionHeader) }

func (h *Handler) start(w http.ResponseWriter, r *http.Request) {
	out, err := h.Service.Start(r.Context(), token(r), r.URL.Query().Get("visit"))
	answer(w, r, out, err)
}

func (h *Handler) pay(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in PayRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.Pay(r.Context(), token(r), in)
	answer(w, r, out, err)
}

func (h *Handler) confirm(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in ConfirmRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.Confirm(r.Context(), token(r), in)
	answer(w, r, out, err)
}

func (h *Handler) simulate(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in SimulateRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.Simulate(r.Context(), token(r), in)
	answer(w, r, out, err)
}

// webhook reads the raw body (the signature covers its exact bytes) and answers 200 once handled, so Razorpay
// stops sending it. A wrong signature is 400; a passing problem is 500, and Razorpay sends it again.
func (h *Handler) webhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBody))
	if err != nil {
		httpapi.Error(w, r, http.StatusRequestEntityTooLarge, "TOO_LARGE", "The request is too large.", nil)
		return
	}
	err = h.Service.Webhook(r.Context(), body, r.Header.Get("X-Razorpay-Signature"))
	switch {
	case errors.Is(err, payments.ErrBadSignal), errors.Is(err, ErrBadRequest):
		slog.WarnContext(r.Context(), "A payment webhook was refused: the signature is wrong")
		httpapi.Error(w, r, http.StatusBadRequest, "INVALID_SIGNATURE", "Not allowed.", nil)
	case err != nil:
		httpapi.Internal(w, r, err)
	default:
		httpapi.JSON(w, http.StatusOK, map[string]bool{"received": true})
	}
}

type refundBody struct {
	Reason string `json:"reason" validate:"required,max=300"`
	Actor  string `json:"actor" validate:"required,max=40"`
}

// refundAnswer is the order's refund as Mission Control shows it.
type refundAnswer struct {
	RefundID string `json:"refund_id"`
	Status   string `json:"status"`
}

// refund is Mission Control's Cancel and refund. Only a signed call gets in; a repeat finds the same refund.
func (h *Handler) refund(w http.ResponseWriter, r *http.Request) {
	if len(h.Keys) == 0 {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "INTERNAL_NOT_CONFIGURED", "Internal calls are not set up on this server.", nil)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		httpapi.Error(w, r, http.StatusRequestEntityTooLarge, "TOO_LARGE", "The request is too large.", nil)
		return
	}
	now := time.Now()
	if h.Now != nil {
		now = h.Now()
	}
	if _, reason := h.Keys.Check(r.Method, r.URL.Path, r.URL.RawQuery, r.Header, body, now); reason != internalcall.ReasonOK {
		slog.WarnContext(r.Context(), "Internal call refused", "reason", string(reason))
		httpapi.Error(w, r, http.StatusUnauthorized, "INVALID_SIGNATURE", "Not allowed.", nil)
		return
	}
	var in refundBody
	r.Body = io.NopCloser(bytes.NewReader(body))
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if !actorRe.MatchString(in.Actor) {
		httpapi.Error(w, r, http.StatusBadRequest, "VALIDATION", "The actor must be a staff member.", nil)
		return
	}
	row, err := h.Service.Refund(r.Context(), chi.URLParam(r, "id"), in.Reason, in.Actor)
	if err == nil || errors.Is(err, ErrRefundNotReady) {
		if err != nil {
			slog.WarnContext(r.Context(), "Refund recorded but not sent yet", "order_id", chi.URLParam(r, "id"), "error", err)
		} else {
			slog.InfoContext(r.Context(), "Order cancelled and refunded from Mission Control", "order_id", chi.URLParam(r, "id"), "status", row.Status)
		}
		httpapi.JSON(w, http.StatusOK, refundAnswer{RefundID: row.ID, Status: row.Status})
		return
	}
	answer(w, r, nil, err)
}

func answer(w http.ResponseWriter, r *http.Request, v any, err error) {
	var fe FieldsError
	switch {
	case errors.As(err, &fe):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "VALIDATION", "Please check the address.", fe.Fields)
	case errors.Is(err, errAddressLimit):
		httpapi.Error(w, r, http.StatusConflict, "ADDRESS_LIMIT", "You have 20 addresses saved. Please remove one first.", nil)
	case errors.Is(err, ErrSignedOut):
		httpapi.Error(w, r, http.StatusUnauthorized, "SIGNED_OUT", "Please sign in to place your order.", nil)
	case errors.Is(err, ErrBadRequest):
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "Something in that was not right.", nil)
	case errors.Is(err, ErrEmptyBag):
		httpapi.Error(w, r, http.StatusConflict, "EMPTY_BAG", "Nothing in your bag can be ordered right now.", nil)
	case errors.Is(err, ErrBagChanged):
		httpapi.Error(w, r, http.StatusConflict, "BAG_CHANGED", "Your bag changed while you were here. Please check it and try again.", nil)
	case errors.Is(err, ErrNoAddress):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "NO_ADDRESS", "Please choose a delivery address.", nil)
	case errors.Is(err, ErrNotFound):
		httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "We could not find that order.", nil)
	case errors.Is(err, ErrNoInvoice):
		httpapi.Error(w, r, http.StatusNotFound, "NO_INVOICE", "This order has no invoice yet. It is made when your order is packed.", nil)
	case errors.Is(err, ErrWrongEngine):
		httpapi.Error(w, r, http.StatusConflict, "WRONG_ENGINE", "This payment cannot be finished here.", nil)
	case errors.Is(err, ErrNotPaid):
		httpapi.Error(w, r, http.StatusPaymentRequired, "NOT_PAID", "The payment did not go through. Nothing was charged, so you can try again.", nil)
	case errors.Is(err, ErrUnavailable):
		httpapi.Error(w, r, http.StatusServiceUnavailable, "PAYMENTS_UNAVAILABLE", "Payments are not available for a moment. Please try again shortly.", nil)
	case errors.Is(err, ErrStartOver):
		httpapi.Error(w, r, http.StatusConflict, "START_OVER", "This checkout ran out of time. Please check your bag and pay again.", nil)
	case errors.Is(err, ErrTooManyOpen):
		msg, fields := tooManyOpen(err, time.Now())
		httpapi.Error(w, r, http.StatusTooManyRequests, "TOO_MANY_OPEN", msg, fields)
	case errors.Is(err, ErrCannotRefund):
		httpapi.Error(w, r, http.StatusConflict, "CANNOT_REFUND", "This order cannot be refunded here.", nil)
	case err != nil:
		httpapi.Internal(w, r, err)
	default:
		w.Header().Set("Cache-Control", "no-store")
		httpapi.JSON(w, http.StatusOK, v)
	}
}

// tooManyOpen says when the shopper can pay again: the moment their first open checkout lets its pieces go. The
// seconds left go in retry_in, so the page counts down on its own clock and never trusts the two clocks to agree.
func tooManyOpen(err error, now time.Time) (string, map[string]string) {
	var t TooManyOpen
	if !errors.As(err, &t) || t.FreeAt.IsZero() {
		return "You have checkouts still open. Please try again in a few minutes.", nil
	}
	left := int(math.Ceil(t.FreeAt.Sub(now).Seconds()))
	if left < 1 {
		left = 1
	}
	return "You have checkouts still open. You can try again at " + t.FreeAt.In(ist).Format("3:04 PM") + " IST.",
		map[string]string{"retry_in": strconv.Itoa(left)}
}
