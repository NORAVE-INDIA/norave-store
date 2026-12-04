package checkout

import (
	"errors"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
)

// CodeHeader carries the redeem code the shopper chose, from the website's server (its cookie), as for the session.
const CodeHeader = "X-Norave-Code"

// CodeRefused is a code that cannot be used for this Pay (used up, already used by this shopper, a first order
// only), in the words the shopper reads. The plan without it is still there for the next tap.
type CodeRefused struct{ Words string }

func (e CodeRefused) Error() string { return "code refused: " + e.Words }

// IsCodeRefused says whether err is a refused code, and its words.
func IsCodeRefused(err error) (string, bool) {
	var c CodeRefused
	if errors.As(err, &c) {
		return c.Words, true
	}
	return "", false
}

// ApplyCode takes a code off the plan: each line it covers saves whole rupees, never below ₹1 a piece, and the total
// drops by the saving. typed is what the shopper gave ("" for none); found says whether an active code has that text.
// A code that gives nothing here leaves the plan as it was, with the reason in CodeProblem.
func ApplyCode(p *Plan, typed string, c codes.Code, found bool, now time.Time) {
	if typed == "" {
		return
	}
	p.CodeTried = typed
	if !found {
		p.CodeProblem = codes.WordsUnknown
		return
	}
	pieces := make([]codes.Piece, len(p.Lines))
	for i, l := range p.Lines {
		pieces[i] = codes.Piece{ProductID: l.ProductID, VariantID: l.VariantID, UnitPaise: l.PricePaise, Quantity: l.Quantity}
	}
	if why := codes.Refusal(c, pieces, now, rupees); why != "" {
		p.CodeProblem = why
		return
	}
	per, total := codes.Savings(c, pieces)
	if total == 0 { // a tiny price where the saving rounds to nothing: no use is taken for nothing
		p.CodeProblem = codes.WordsNotHere
		return
	}
	for i := range p.Lines {
		p.Lines[i].DiscountPaise = per[i]
	}
	p.DiscountPaise, p.TotalPaise = total, p.SubtotalPaise-total
	p.Code, p.CodeRef = c.Text, &c
}

// DropCode takes a code back off the plan, keeping what the shopper gave and why it gives nothing.
func DropCode(p *Plan, why string) {
	for i := range p.Lines {
		p.Lines[i].DiscountPaise = 0
	}
	p.DiscountPaise, p.TotalPaise = 0, p.SubtotalPaise
	p.Code, p.CodeRef, p.CodeProblem = "", nil, why
}
