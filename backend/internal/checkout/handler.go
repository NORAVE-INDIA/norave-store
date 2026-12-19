package checkout

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"math"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/payments"
)

// SessionHeader carries the signed in shopper's session token from the website's server, as for the bag.
const SessionHeader = "X-Norave-Session"

// TrackKeyHeader carries a tracking link's key from the store's edge for live updates (Phase 1). A header, never the
// address, so the key is not kept in request logs.
const TrackKeyHeader = "X-Norave-Track-Key"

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
	// CourierDays says how many days Shiprocket's pick of courier takes to a pin code and whether any courier reaches
	// it (5a4); ok is false when the store cannot ask now. nil leaves the arrival by pin code out.
	CourierDays func(ctx context.Context, pin string) (days int, reaches, ok bool)
}

// Routes registers the shopper routes under /v1.
func Routes(r chi.Router, h *Handler) {
	// When a Ready to ship piece bought now arrives, for the product page (Phase 19f3).
	r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/delivery", h.delivery)
	// The day a ready piece reaches one pin code, from Shiprocket's pick of courier (5a4). Each pin code may ask
	// Shiprocket, so it is kept slower than the other reads.
	r.With(httpapi.RateLimitNetwork(paysPerMinute)).Get("/delivery/{pin}", h.deliveryTo)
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
	// A review of a piece from its page, by anyone signed in (00053): the shopper's own, written, changed or removed.
	r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/products/{slug}/my-review", h.openReview)
	r.With(httpapi.RateLimitNetwork(paysPerMinute)).Put("/products/{slug}/my-review", h.writeOpenReview)
	r.With(httpapi.RateLimitNetwork(paysPerMinute)).Delete("/products/{slug}/my-review", h.removeOpenReview)
	r.Route("/orders", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/", h.orders)
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/{number}", h.order)
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/{number}/invoice", h.invoice)
		// Live updates (S12g-2b): the store's edge asks which room the owner's open order page may join.
		r.With(httpapi.RateLimitNetwork(readsPerMinute)).Get("/{number}/live", h.liveRoom)
		// Cancel order and Keep my order (S10a1-2): a request the team or the sweep settles, kept as slow as paying.
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Post("/{number}/cancel", h.cancel)
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Post("/{number}/keep", h.keep)
		// Help with this order (S10a1-3): a ticket and the shopper's answers on it.
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Post("/{number}/tickets", h.openTicket)
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Post("/{number}/tickets/{ticket}/messages", h.replyTicket)
		// Return or exchange (5b1): a request with its photos (up to the general body limit), and calling it off.
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Post("/{number}/returns", h.askReturn)
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Post("/{number}/returns/{return}/call-off", h.callOffReturn)
		// Reviews (Phase 8): the buyer writes, changes or removes the review of a piece they kept, with its photos.
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Put("/{number}/reviews/{variant}", h.writeReview)
		r.With(httpapi.RateLimitNetwork(paysPerMinute)).Delete("/{number}/reviews/{variant}", h.removeReview)
		// Track your order needs only a number and an email, so guessing is kept slow.
		r.With(httpapi.RateLimitNetwork(tracksPerMinute)).Post("/track", h.track)
		// The link in the On its way email: the order's own random key opens its progress without signing in.
		r.With(httpapi.RateLimitNetwork(tracksPerMinute)).Get("/track/{number}", h.trackByLink)
	})
}

// deliveryAnswer is when a Ready to ship piece bought now reaches the shopper, as IST dates, and the working days
// behind them (to leave us, then with the courier) for the product data search engines read (U2).
type deliveryAnswer struct {
	ArriveFrom  string `json:"arrive_from"`
	ArriveBy    string `json:"arrive_by"`
	HandlingMin int    `json:"handling_min"`
	HandlingMax int    `json:"handling_max"`
	TransitMin  int    `json:"transit_min"`
	TransitMax  int    `json:"transit_max"`
}

func (h *Handler) delivery(w http.ResponseWriter, r *http.Request) {
	win, err := h.Service.Store.DeliveryWindow(r.Context())
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	from, by := win.Arrival(h.Service.now())
	// The dates move at most once a day, so a few minutes of keeping is safe.
	w.Header().Set("Cache-Control", "public, max-age=300")
	cMin, cMax := win.Courier()
	httpapi.JSON(w, http.StatusOK, deliveryAnswer{
		ArriveFrom: from.Format(time.DateOnly), ArriveBy: by.Format(time.DateOnly),
		HandlingMin: win.Min, HandlingMax: win.Max, TransitMin: cMin, TransitMax: cMax,
	})
}

// pinCode is a six digit pin code, never starting with 0.
var pinCode = regexp.MustCompile(`^[1-9][0-9]{5}$`)

// arrivalTo is the day a ready piece reaches one pin code, or that no courier reaches it.
type arrivalTo struct {
	Reaches  bool   `json:"reaches"`
	ArriveBy string `json:"arrive_by,omitempty"`
}

// deliveryTo answers the arrival day for a pin code: the last day the piece may leave plus the days of Shiprocket's
// pick of courier, counted like the window. 204 when the store cannot say (or the courier gave no days), so the page
// keeps the general window.
func (h *Handler) deliveryTo(w http.ResponseWriter, r *http.Request) {
	pin := chi.URLParam(r, "pin")
	if !pinCode.MatchString(pin) {
		httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Please enter the six digits of your pin code.", nil)
		return
	}
	if h.CourierDays == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	days, reaches, ok := h.CourierDays(r.Context(), pin)
	if !ok || (reaches && days < 1) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	if !reaches {
		httpapi.JSON(w, http.StatusOK, arrivalTo{})
		return
	}
	win, err := h.Service.Store.DeliveryWindow(r.Context())
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	httpapi.JSON(w, http.StatusOK, arrivalTo{Reaches: true, ArriveBy: workdaysAfter(h.Service.now(), win.Max+days).Format(time.DateOnly)})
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

// liveRoom answers the live room of one of the shopper's own orders, or of the order a tracking link's key opens. A
// key, when sent, decides alone: a wrong key is 404 even for a signed in shopper, so it never falls back to the session.
func (h *Handler) liveRoom(w http.ResponseWriter, r *http.Request) {
	if k := r.Header.Get(TrackKeyHeader); k != "" {
		out, err := h.Book.LiveRoomByLink(r.Context(), chi.URLParam(r, "number"), k)
		answer(w, r, out, err)
		return
	}
	out, err := h.Book.LiveRoom(r.Context(), token(r), chi.URLParam(r, "number"))
	answer(w, r, out, err)
}

// cancel asks to cancel one of the shopper's own orders before it is packed.
func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in CancelRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.Cancel(r.Context(), token(r), chi.URLParam(r, "number"), in)
	answer(w, r, out, err)
}

// openTicket opens Help with this order on one of the shopper's own orders.
func (h *Handler) openTicket(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in TicketRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.OpenTicket(r.Context(), token(r), chi.URLParam(r, "number"), in)
	answer(w, r, out, err)
}

// replyTicket adds the shopper's answer to one of their open tickets.
func (h *Handler) replyTicket(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in TicketReply
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.ReplyTicket(r.Context(), token(r), chi.URLParam(r, "number"), chi.URLParam(r, "ticket"), in)
	answer(w, r, out, err)
}

// askReturn makes a return or exchange request on one of the shopper's own delivered orders.
func (h *Handler) askReturn(w http.ResponseWriter, r *http.Request) {
	var in ReturnAsk
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.AskReturn(r.Context(), token(r), chi.URLParam(r, "number"), in)
	answer(w, r, out, err)
}

// callOffReturn calls off the shopper's own request while no pickup is booked.
func (h *Handler) callOffReturn(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.CallOffReturn(r.Context(), token(r), chi.URLParam(r, "number"), chi.URLParam(r, "return"))
	answer(w, r, out, err)
}

// writeReview writes or changes the shopper's review of one piece of their own delivered order.
func (h *Handler) writeReview(w http.ResponseWriter, r *http.Request) {
	var in ReviewWrite
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.WriteReview(r.Context(), token(r), chi.URLParam(r, "number"), chi.URLParam(r, "variant"), in)
	answer(w, r, out, err)
}

// removeReview removes the shopper's own review of one piece.
func (h *Handler) removeReview(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.RemoveReview(r.Context(), token(r), chi.URLParam(r, "number"), chi.URLParam(r, "variant"))
	answer(w, r, out, err)
}

// openReview is the shopper's own review of a piece from its page, and the order in which they kept it.
func (h *Handler) openReview(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.OpenReview(r.Context(), token(r), chi.URLParam(r, "slug"))
	answer(w, r, out, err)
}

// writeOpenReview writes or changes the shopper's review of a piece from its page.
func (h *Handler) writeOpenReview(w http.ResponseWriter, r *http.Request) {
	var in ReviewWrite
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.WriteOpenReview(r.Context(), token(r), chi.URLParam(r, "slug"), in)
	answer(w, r, out, err)
}

// removeOpenReview removes the shopper's review of a piece written from its page.
func (h *Handler) removeOpenReview(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.RemoveOpenReview(r.Context(), token(r), chi.URLParam(r, "slug"))
	answer(w, r, out, err)
}

// keep withdraws the shopper's own request to cancel: the order goes ahead.
func (h *Handler) keep(w http.ResponseWriter, r *http.Request) {
	out, err := h.Book.Keep(r.Context(), token(r), chi.URLParam(r, "number"))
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
	r.Post("/orders/{id}/keep", h.keepForTeam)
	r.Post("/tickets/{id}/{action}", h.teamTicket)
	r.Post("/reviews/{id}/{action}", h.teamReview)
	r.Post("/orders/{id}/returns/{number}/pickup", h.teamReturnPickup)
	r.Post("/orders/{id}/returns/{number}/settle", h.teamSettleReturn)
	r.Post("/orders/{id}/returns/{number}/{action}", h.teamReturn)
}

// returnBody is Mission Control's approve or refuse: who, and for a refusal the words the shopper reads.
type returnBody struct {
	Actor  string `json:"actor" validate:"required"`
	Reason string `json:"reason" validate:"max=2000"`
}

// teamReturn is Mission Control's answer on a return or exchange request (5b2).
func (h *Handler) teamReturn(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in returnBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	err := h.Book.TeamReturn(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "number"), chi.URLParam(r, "action"), in.Actor, in.Reason)
	answer(w, r, map[string]bool{"done": true}, err)
}

// teamSettleReturn is Mission Control's settle of a return or exchange that is back and checked (5b5).
func (h *Handler) teamSettleReturn(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in SettleAsk
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Book.TeamSettleReturn(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "number"), in)
	answer(w, r, out, err)
}

// pickupBody is Mission Control's booked return pickup (5b3): who, the courier, its tracking number and the day.
type pickupBody struct {
	Actor    string `json:"actor" validate:"required"`
	Courier  string `json:"courier" validate:"required,max=80"`
	Tracking string `json:"tracking" validate:"required,max=40"`
	PickupOn string `json:"pickup_on" validate:"omitempty,datetime=2006-01-02"`
}

// teamReturnPickup is Mission Control's pickup for an approved return or exchange (5b3).
func (h *Handler) teamReturnPickup(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in pickupBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	p := ReturnPickup{Courier: in.Courier, Tracking: in.Tracking}
	if d, err := time.Parse(time.DateOnly, in.PickupOn); err == nil {
		p.On = &d
	}
	err := h.Book.TeamReturnPickup(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "number"), in.Actor, p)
	answer(w, r, map[string]bool{"done": true}, err)
}

// ticketBody is Mission Control's reply, note or close: who, and the words (the reply, the note or the outcome).
type ticketBody struct {
	Actor string `json:"actor" validate:"required"`
	Text  string `json:"text" validate:"required,max=8000"`
}

// teamTicket is Mission Control's reply, note or close on a ticket (S10a1-3).
func (h *Handler) teamTicket(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in ticketBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	err := h.Book.TeamTicket(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "action"), in.Actor, in.Text)
	answer(w, r, map[string]bool{"done": true}, err)
}

// teamReview is Mission Control's decision or reply on a review (8b).
func (h *Handler) teamReview(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in ReviewDecision
	if !httpapi.Decode(w, r, &in) {
		return
	}
	err := h.Book.TeamReview(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "action"), in)
	answer(w, r, map[string]bool{"done": true}, err)
}

func token(r *http.Request) string { return r.Header.Get(SessionHeader) }

func (h *Handler) start(w http.ResponseWriter, r *http.Request) {
	// The code comes from the browser's cookie, which it can set to anything: wrong ones count towards its network's day.
	ctx := codes.WithNetwork(r.Context(), httpapi.WideNetworkOf(r))
	out, err := h.Service.Start(ctx, token(r), r.URL.Query().Get("visit"), r.Header.Get(CodeHeader))
	answer(w, r, out, err)
}

func (h *Handler) pay(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	var in PayRequest
	if !httpapi.Decode(w, r, &in) {
		return
	}
	in.Code = r.Header.Get(CodeHeader)
	out, err := h.Service.Pay(codes.WithNetwork(r.Context(), httpapi.WideNetworkOf(r)), token(r), in)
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
	// After is set for an order refunded after it left us: came_back or lost (13b-3d).
	After string `json:"after" validate:"omitempty,oneof=came_back lost"`
}

// refundAnswer is the order's refund as Mission Control shows it.
type refundAnswer struct {
	RefundID string `json:"refund_id"`
	Status   string `json:"status"`
}

// signed lets in only a call Mission Control signed, and puts its body back for decoding. It answers false after
// writing the refusal.
func (h *Handler) signed(w http.ResponseWriter, r *http.Request) bool {
	now := time.Now()
	if h.Now != nil {
		now = h.Now()
	}
	return h.Keys.Signed(w, r, maxBody, now)
}

// keepBody is Mission Control's "The shopper kept the order": who, and what was agreed.
type keepBody struct {
	Actor string `json:"actor" validate:"required"`
	Note  string `json:"note" validate:"max=300"`
}

// keepForTeam is Mission Control's "The shopper kept the order". It answers whether an open request was closed.
func (h *Handler) keepForTeam(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in keepBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	kept, err := h.Service.KeepForTeam(r.Context(), chi.URLParam(r, "id"), in.Actor, in.Note)
	if err == nil {
		slog.InfoContext(r.Context(), "Cancel request closed from Mission Control, the order goes ahead", "order_id", chi.URLParam(r, "id"), "kept", kept)
		httpapi.JSON(w, http.StatusOK, map[string]bool{"kept": kept})
		return
	}
	answer(w, r, nil, err)
}

// refund is Mission Control's Cancel and refund. Only a signed call gets in; a repeat finds the same refund.
func (h *Handler) refund(w http.ResponseWriter, r *http.Request) {
	if !h.signed(w, r) {
		return
	}
	var in refundBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if !actorRe.MatchString(in.Actor) {
		httpapi.Error(w, r, http.StatusBadRequest, "VALIDATION", "The actor must be a staff member.", nil)
		return
	}
	refund := h.Service.Refund
	if in.After != "" {
		refund = func(ctx context.Context, id, reason, actor string) (RefundRow, error) {
			return h.Service.RefundReturned(ctx, id, reason, actor, in.After)
		}
	}
	row, err := refund(r.Context(), chi.URLParam(r, "id"), in.Reason, in.Actor)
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
	codeWords, codeRefused := IsCodeRefused(err)
	switch {
	case codeRefused:
		httpapi.Error(w, r, http.StatusConflict, "CODE_REFUSED", codeWords, nil)
	case errors.As(err, &fe):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "VALIDATION", "Please check the address.", fe.Fields)
	case errors.Is(err, errAddressLimit):
		httpapi.Error(w, r, http.StatusConflict, "ADDRESS_LIMIT", "You have 20 addresses saved. Please remove one first.", nil)
	case errors.Is(err, ErrSignedOut):
		httpapi.Error(w, r, http.StatusUnauthorized, "SIGNED_OUT", "Please sign in to place your order.", nil)
	case errors.Is(err, ErrNameNeeded):
		httpapi.Error(w, r, http.StatusForbidden, "NAME_NEEDED", "Please add your name to your account first.", nil)
	case errors.Is(err, ErrBadRequest):
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "Something in that was not right.", nil)
	case errors.Is(err, ErrEmptyBag):
		httpapi.Error(w, r, http.StatusConflict, "EMPTY_BAG", "Nothing in your bag can be ordered right now.", nil)
	case errors.Is(err, ErrBagChanged):
		httpapi.Error(w, r, http.StatusConflict, "BAG_CHANGED", "Your bag has been refreshed with the pieces available to you now. Kindly review it before you continue.", nil)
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
	case errors.Is(err, ErrTooManyTickets):
		httpapi.Error(w, r, http.StatusTooManyRequests, "TOO_MANY_TICKETS", "You have asked for help 5 times today. We answer each one, so please wait for our reply.", nil)
	case errors.Is(err, ErrTicketClosed):
		httpapi.Error(w, r, http.StatusConflict, "TICKET_CLOSED", "This conversation is closed. Choose Help with this order to ask again.", nil)
	case errors.Is(err, ErrCannotCancel):
		httpapi.Error(w, r, http.StatusConflict, "CANNOT_CANCEL", "This order is packed already, so it can no longer be cancelled here. Choose Help with this order and we will sort it out.", nil)
	case errors.Is(err, ErrReturnClosed):
		httpapi.Error(w, r, http.StatusConflict, "RETURN_CLOSED", "Returns and exchanges for this order closed 7 days after it was delivered. Choose Help with this order and we will look at it with you.", nil)
	case errors.Is(err, ErrReturnOpen):
		httpapi.Error(w, r, http.StatusConflict, "RETURN_OPEN", "This order already has a return or exchange in progress. You can follow it on this page.", nil)
	case errors.Is(err, ErrPhotosNeeded):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "PHOTOS_NEEDED", "Please add at least one photo of the piece, so our team can see it.", nil)
	case errors.Is(err, ErrBadPhoto):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "BAD_PHOTO", "One of the photos could not be read. Please choose it again or take another.", nil)
	case errors.Is(err, ErrReviewWords):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "REVIEW_WORDS", "Please write a few words about the piece, up to 1,000 letters.",
			map[string]string{"body": "A few words, up to 1,000 letters, please."})
	case errors.Is(err, ErrCannotReview):
		httpapi.Error(w, r, http.StatusConflict, "CANNOT_REVIEW", "Only a piece that was delivered and kept can be reviewed.", nil)
	case errors.Is(err, ErrPieceNotSold):
		httpapi.Error(w, r, http.StatusConflict, "PIECE_NOT_SOLD", "This piece is no longer in the store, so it cannot be reviewed.", nil)
	case errors.Is(err, ErrReviewChanged):
		httpapi.Error(w, r, http.StatusConflict, "REVIEW_CHANGED", "The buyer changed this review just now. Please read it again.", nil)
	case errors.Is(err, ErrReviewAsBuyer):
		httpapi.Error(w, r, http.StatusConflict, "REVIEW_FROM_ORDER", "You have this piece. Please review it from your order, so it shows as a verified buyer's review.", nil)
	case errors.Is(err, ErrTooManyReviews):
		httpapi.Error(w, r, http.StatusTooManyRequests, "TOO_MANY_REVIEWS", "You have written or changed reviews 10 times in the last hour. Please try again a little later.", nil)
	case errors.Is(err, ErrSizeGone):
		httpapi.Error(w, r, http.StatusConflict, "SIZE_GONE", "The size you chose has just been taken. Please choose another.", nil)
	case errors.Is(err, ErrCannotCallOff):
		httpapi.Error(w, r, http.StatusConflict, "CANNOT_CALL_OFF", "This request has moved on, so it can no longer be called off here. Choose Help with this order and we will sort it out.", nil)
	case errors.Is(err, ErrReturnMoved):
		httpapi.Error(w, r, http.StatusConflict, "RETURN_MOVED", "This request no longer waits for an answer. It may have been answered or called off a moment ago.", nil)
	case errors.Is(err, ErrPickupMoved):
		httpapi.Error(w, r, http.StatusConflict, "PICKUP_MOVED", "This request is not waiting for a pickup. It may have been called off, or booked with another tracking number.", nil)
	case errors.Is(err, ErrCannotRefund):
		httpapi.Error(w, r, http.StatusConflict, "CANNOT_REFUND", "This order cannot be refunded here.", nil)
	case errors.Is(err, ErrSettleMoved):
		httpapi.Error(w, r, http.StatusConflict, "SETTLE_MOVED", "This request is not back with us and waiting to be settled.", nil)
	case errors.Is(err, ErrSettleClash):
		httpapi.Error(w, r, http.StatusConflict, "SETTLE_CLASH", "A new size and a piece sent back are the same size. Settle one of them another way.", nil)
	case errors.Is(err, ErrRefundTooMuch):
		httpapi.Error(w, r, http.StatusConflict, "REFUND_TOO_MUCH", "This refund would give back more than was paid for the order.", nil)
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
