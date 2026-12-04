package bag

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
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
}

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
	var idx []int
	var pieces []codes.Piece
	for i, l := range b.Lines {
		if l.counted() {
			idx = append(idx, i)
			pieces = append(pieces, codes.Piece{ProductID: l.ProductID, VariantID: l.VariantID, UnitPaise: l.PricePaise, Quantity: l.Quantity})
		}
	}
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

// withCode applies the code the website sent to a bag answer. A code that cannot be read leaves the bag whole.
func (h *Handler) withCode(r *http.Request, b Bag) Bag {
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
	ApplyCode(&b, text, c, found, time.Now())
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
	ApplyCode(&b, text, c, found, time.Now())
	if text == "" {
		b.CodeProblem = codes.WordsUnknown
	}
	answer(w, r, b, nil)
}

// pieceCode is the shopper's code on one product page (7b2): for each size the code covers, the price with it alone,
// whole rupees as the bag takes it. The page stays the same for everyone and asks this from the browser, only while
// it holds a code. Nothing when there is no code, it is not on, or it covers no size here.
type pieceAnswer struct {
	// Known is false when the kept code is not a code (switched off, or never one), so the website forgets it.
	Known         bool             `json:"known"`
	Code          string           `json:"code"`
	MinOrderPaise int64            `json:"min_order_paise"`
	Prices        map[string]int64 `json:"prices"`
}

func (h *Handler) pieceCode(w http.ResponseWriter, r *http.Request) {
	out := pieceAnswer{Prices: map[string]int64{}}
	text := codes.Clean(r.Header.Get(CodeHeader))
	slug := chi.URLParam(r, "slug")
	if text == "" || h.Codes == nil || len(slug) > 200 {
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
	for _, p := range pieces {
		if _, saving := codes.Savings(c, []codes.Piece{p}); saving > 0 {
			out.Prices[p.VariantID] = p.UnitPaise - saving
		}
	}
	if len(out.Prices) > 0 {
		out.Code, out.MinOrderPaise = c.Text, c.MinOrderPaise
	}
	httpapi.JSON(w, http.StatusOK, out)
}
