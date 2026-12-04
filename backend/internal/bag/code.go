package bag

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// CodeHeader carries the shopper's redeem code from the website's server (its cookie), as checkout reads it.
const CodeHeader = "X-Norave-Code"

// CodeStore reads codes and keeps the daily count of wrong tries (Phase 7, step 7b2).
type CodeStore interface {
	FindCode(ctx context.Context, text string) (codes.Code, bool, error)
	TooManyTries(ctx context.Context, network string) (bool, error)
	NoteWrongTry(ctx context.Context, network string) error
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
	if why := codes.Refusal(c, pieces, now, rupees); why != "" {
		b.CodeProblem = why
		return
	}
	per, total := codes.Savings(c, pieces)
	if total == 0 {
		b.CodeProblem = codes.WordsNotHere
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
		ApplyCode(&b, "", codes.Code{}, false, time.Now())
		b.CodeTried, b.CodeProblem = "", codes.WordsUnknown
		return b
	}
	c, found, err := h.Codes.FindCode(r.Context(), text)
	if err != nil {
		return b // the bag still shows; the code is checked again at checkout
	}
	ApplyCode(&b, text, c, found, time.Now())
	return b
}

type codeBody struct {
	Code string `json:"code" validate:"max=60"`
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
	network := httpapi.NetworkOf(r)
	if over, err := h.Codes.TooManyTries(r.Context(), network); err != nil {
		httpapi.Internal(w, r, err)
		return
	} else if over {
		httpapi.Error(w, r, http.StatusTooManyRequests, "TOO_MANY_CODES", "Too many codes were tried from here today. Please try again tomorrow.", nil)
		return
	}
	b, err := h.Service.Get(r.Context(), Change{Key: r.Header.Get(KeyHeader), Session: r.Header.Get(SessionHeader)})
	if err != nil {
		answer(w, r, b, err)
		return
	}
	text := codes.Clean(in.Code)
	found := false
	var c codes.Code
	if text != "" {
		if c, found, err = h.Codes.FindCode(r.Context(), text); err != nil {
			httpapi.Internal(w, r, err)
			return
		}
	}
	if !found {
		if err := h.Codes.NoteWrongTry(r.Context(), network); err != nil {
			httpapi.Internal(w, r, err)
			return
		}
	}
	ApplyCode(&b, text, c, found, time.Now())
	if text == "" {
		b.CodeProblem = codes.WordsUnknown
	}
	answer(w, r, b, nil)
}
