package bag

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// CodeHeader carries the shopper's redeem code from the website's server (its cookie), as checkout reads it.
const CodeHeader = "X-Norave-Code"

// CodeStore reads codes (Phase 7, step 7b2). FindCode counts a wrong code towards the network in the context
// (codes.WithNetwork) and answers codes.ErrTooManyTries once it has used its day.
type CodeStore interface {
	FindCode(ctx context.Context, text string) (codes.Code, bool, error)
	PieceSizes(ctx context.Context, slug string) ([]codes.Piece, error)
	// Offered is the codes the bag shows this shopper by itself ("" for a guest), each still theirs to use.
	Offered(ctx context.Context, customer string) ([]codes.Code, error)
	// UseRefused is why this account may not use the code, in its words, "" when it may.
	UseRefused(ctx context.Context, c codes.Code, customer string) (string, error)
}

// Offer is a code the bag shows by itself: what it saves on this bag, or how much more the bag needs for it.
type Offer struct {
	Code       string `json:"code"`
	SavesPaise int64  `json:"saves_paise"`
	ShortPaise int64  `json:"short_paise"`
	FirstOrder bool   `json:"first_order"`
}

// maxOffers is the most codes a bag shows by itself.
const maxOffers = 3

// shopperCtx marks the request with the shopper's network, so every code read for it counts wrong tries: a kept code
// comes from the browser's cookie, which it can set to anything.
func shopperCtx(r *http.Request) context.Context {
	return codes.WithNetwork(r.Context(), httpapi.WideNetworkOf(r))
}

// rupees is paise as the shopper reads it, for a code's minimum bag ("₹3,000").
func rupees(p int64) string {
	s := strconv.FormatInt(p/100, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return "₹" + s
}

// pieces are the lines that can still be bought, as a code sees them, and where each sits in the bag.
func (b Bag) pieces() ([]int, []codes.Piece) {
	var idx []int
	var pieces []codes.Piece
	for i, l := range b.Lines {
		if l.counted() {
			idx = append(idx, i)
			pieces = append(pieces, codes.Piece{ProductID: l.ProductID, VariantID: l.VariantID, UnitPaise: l.PricePaise, Quantity: l.Quantity})
		}
	}
	return idx, pieces
}

// offersFor is what the bag shows of the codes a shopper may use, best saving first: with a code in use only one that
// saves more, else each one that works here, then one the bag is close to (at least two thirds of its minimum).
func offersFor(b Bag, list []codes.Code, now time.Time) []Offer {
	_, pieces := b.pieces()
	if len(pieces) == 0 {
		return nil
	}
	var out []Offer
	for _, c := range list {
		if c.Text == b.CodeTried {
			continue // in use, or its own line already says why it gives nothing
		}
		o := Offer{Code: c.Text, FirstOrder: c.FirstOrderOnly}
		if short := c.MinOrderPaise - b.SubtotalPaise; short > 0 {
			c.MinOrderPaise = 0
			if _, total, _ := codes.Apply(c, pieces, now, rupees); total > 0 && b.Code == "" && short*3 <= b.SubtotalPaise+short {
				o.ShortPaise = short
				out = append(out, o)
			}
			continue
		}
		if _, total, _ := codes.Apply(c, pieces, now, rupees); total > b.DiscountPaise {
			o.SavesPaise = total
			out = append(out, o)
		}
	}
	slices.SortStableFunc(out, func(x, y Offer) int {
		return cmp.Or(cmp.Compare(y.SavesPaise, x.SavesPaise), cmp.Compare(x.ShortPaise, y.ShortPaise))
	})
	return out[:min(len(out), maxOffers)]
}

// use puts a code that was read on the bag, unless this account may not use it (used already, or for a first order):
// said here, not first at checkout. One that can never work for them is not kept.
func (h *Handler) use(ctx context.Context, b *Bag, text string, c codes.Code, found bool) {
	if found && b.customer != "" {
		why, err := h.Codes.UseRefused(ctx, c, b.customer)
		if err != nil {
			slog.WarnContext(ctx, "The uses of a code could not be read, checkout checks them again", "code", c.Text, "error", err)
		}
		if why != "" {
			b.CodeTried, b.CodeProblem, b.CodeKeep = text, why, why == codes.WordsUsedUp
			return
		}
	}
	ApplyCode(b, text, c, found, time.Now())
}

// withOffers adds the codes the bag shows by itself. When they cannot be read the bag shows none.
func (h *Handler) withOffers(ctx context.Context, b Bag) Bag {
	if h.Codes == nil || b.Count == 0 {
		return b
	}
	list, err := h.Codes.Offered(ctx, b.customer)
	if err != nil {
		slog.WarnContext(ctx, "Bag shown without its codes to choose from, they could not be read", "error", err)
		return b
	}
	b.Offers = offersFor(b, list, time.Now())
	return b
}

// ApplyCode takes the shopper's code off the bag the same way checkout does: whole rupees on the pieces it covers,
// never below ₹1 a piece, only on lines that can still be bought. A code that gives nothing here says why; one that
// exists is kept by the website (CodeKeep) so it applies once the bag reaches it.
func ApplyCode(b *Bag, typed string, c codes.Code, found bool, now time.Time) {
	b.TotalPaise = b.SubtotalPaise
	if typed == "" {
		return
	}
	b.CodeTried = typed
	if !found {
		b.CodeProblem = codes.WordsUnknown
		return
	}
	b.CodeKeep = true
	idx, pieces := b.pieces()
	if len(pieces) == 0 {
		return
	}
	per, total, why := codes.Apply(c, pieces, now, rupees)
	if why != "" {
		b.CodeProblem = why
		return
	}
	for k, i := range idx {
		b.Lines[i].DiscountPaise = per[k]
	}
	b.DiscountPaise, b.TotalPaise, b.Code = total, b.SubtotalPaise-total, c.Text
}

// withCode applies the code the website sent to a bag answer, and adds the codes it shows by itself.
func (h *Handler) withCode(r *http.Request, b Bag) Bag {
	return h.withOffers(r.Context(), h.kept(r, b))
}

// kept applies the code the website sent. A code that cannot be read leaves the bag whole.
func (h *Handler) kept(r *http.Request, b Bag) Bag {
	b.TotalPaise = b.SubtotalPaise
	typed := strings.TrimSpace(r.Header.Get(CodeHeader))
	if typed == "" || h.Codes == nil {
		return b
	}
	text := codes.Clean(typed)
	if text == "" {
		b.CodeProblem = codes.WordsUnknown
		return b
	}
	c, found, err := h.Codes.FindCode(shopperCtx(r), text)
	if errors.Is(err, codes.ErrTooManyTries) {
		// Said, and the code is kept: it may be a real one, read again tomorrow.
		b.CodeTried, b.CodeProblem, b.CodeKeep = text, codes.WordsTooMany, true
		return b
	}
	if err != nil {
		slog.WarnContext(r.Context(), "Bag shown without its redeem code, the code could not be read", "error", err)
		return b // the bag still shows at its full price; checkout reads the code again
	}
	h.use(r.Context(), &b, text, c, found)
	return b
}

type codeBody struct {
	Code string `json:"code" validate:"max=60"`
	// Visit comes with every bag request from the website; a code try writes no event on it.
	Visit string `json:"visit" validate:"max=40"`
}

// tryCode is a code typed in the bag or at checkout: the bag with it applied, or why it gives nothing. A wrong code
// counts towards the network's day (30 wrong a day, then until tomorrow), so codes cannot be found by trying many.
func (h *Handler) tryCode(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in codeBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if h.Codes == nil {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "CODES_UNAVAILABLE", "Codes cannot be used just now.", nil)
		return
	}
	b, err := h.Service.Get(r.Context(), Change{Key: r.Header.Get(KeyHeader), Session: r.Header.Get(SessionHeader)})
	if err != nil {
		answer(w, r, b, err)
		return
	}
	text := codes.Clean(in.Code)
	c, found, err := h.Codes.FindCode(shopperCtx(r), text)
	if errors.Is(err, codes.ErrTooManyTries) {
		httpapi.Error(w, r, http.StatusTooManyRequests, "TOO_MANY_CODES", codes.WordsTooMany, nil)
		return
	}
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	h.use(r.Context(), &b, text, c, found)
	if text == "" {
		b.CodeProblem = codes.WordsUnknown
	}
	answer(w, r, h.withOffers(r.Context(), b), nil)
}

// pieceCode is the shopper's code on one product page (7b2): for each size the code covers, the price with it alone,
// whole rupees as the bag takes it. Without a code of their own it is the best of the codes the bag shows by itself.
// The page stays the same for everyone and asks this from the browser. Nothing when there is no code, it is not on,
// or it covers no size here.
type pieceAnswer struct {
	// Known is false when the kept code is not a code (switched off, or never one), so the website forgets it.
	Known         bool             `json:"known"`
	Code          string           `json:"code"`
	MinOrderPaise int64            `json:"min_order_paise"`
	Prices        map[string]int64 `json:"prices"`
	// Offered is true when the shopper has not put this code on yet; FirstOrder that it is for a first order only.
	Offered    bool `json:"offered"`
	FirstOrder bool `json:"first_order"`
}

// with fills the answer with a code's price on each size it covers; false when it lowers none.
func (a *pieceAnswer) with(c codes.Code, pieces []codes.Piece) bool {
	prices := map[string]int64{}
	for _, p := range pieces {
		if _, saving := codes.Savings(c, []codes.Piece{p}); saving > 0 {
			prices[p.VariantID] = p.UnitPaise - saving
		}
	}
	if len(prices) == 0 {
		return false
	}
	a.Prices, a.Code, a.MinOrderPaise, a.FirstOrder = prices, c.Text, c.MinOrderPaise, c.FirstOrderOnly
	return true
}

// offeredPiece is pieceCode for a shopper with no code of their own: the code the bag shows by itself that saves the
// most on this piece alone.
func (h *Handler) offeredPiece(r *http.Request, slug string, out *pieceAnswer) error {
	customer, err := h.Service.account(r.Context(), Change{Session: r.Header.Get(SessionHeader)})
	if err != nil {
		return err
	}
	list, err := h.Codes.Offered(r.Context(), customer)
	if err != nil || len(list) == 0 {
		return err
	}
	pieces, err := h.Codes.PieceSizes(r.Context(), slug)
	if err != nil {
		return err
	}
	var most int64
	for _, c := range list {
		var saves int64
		for _, p := range pieces {
			_, s, _ := codes.Apply(c, []codes.Piece{p}, time.Now(), rupees)
			saves = max(saves, s)
		}
		if saves > most && out.with(c, pieces) {
			most, out.Offered = saves, true
		}
	}
	return nil
}

func (h *Handler) pieceCode(w http.ResponseWriter, r *http.Request) {
	out := pieceAnswer{Prices: map[string]int64{}}
	text := codes.Clean(r.Header.Get(CodeHeader))
	slug := chi.URLParam(r, "slug")
	if h.Codes == nil || len(slug) > 200 {
		httpapi.JSON(w, http.StatusOK, out)
		return
	}
	if text == "" {
		if err := h.offeredPiece(r, slug, &out); err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		httpapi.JSON(w, http.StatusOK, out)
		return
	}
	c, found, err := h.Codes.FindCode(shopperCtx(r), text)
	if errors.Is(err, codes.ErrTooManyTries) {
		out.Known = true // not read today, so not forgotten either
		httpapi.JSON(w, http.StatusOK, out)
		return
	}
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	out.Known = found
	if !found || !c.Running(time.Now()) {
		httpapi.JSON(w, http.StatusOK, out)
		return
	}
	pieces, err := h.Codes.PieceSizes(r.Context(), slug)
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	out.with(c, pieces)
	httpapi.JSON(w, http.StatusOK, out)
}
