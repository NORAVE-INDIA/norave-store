// Package codes works out what a redeem code saves on a bag (Phase 7, step 7b1). Mission Control makes the codes;
// the store reads the active ones from catalog_public and applies them here, the same way for the bag, checkout and
// Pay, so the three never disagree. Every saving is whole rupees and never brings a piece below ₹1. A percent code
// saves on each piece it covers; a flat code comes off the order once, shared across the pieces it covers by their
// value. A code with its own saving on each product takes that product's percent, or its rupees off each piece. Plan: norave-workspace/08-strategy/tech/PHASE-7-CODES-PLAN.md.
package codes

import (
	"sort"
	"strings"
	"time"
)

// Rupee is one rupee in paise: every saving is a whole number of them, and every piece keeps at least one.
const Rupee = 100

// Code is an active code as the store reads it. Value is basis points for percent and paise for flat.
type Code struct {
	ID             string
	Text           string
	Kind           string // percent or flat
	Value          int64
	AppliesTo      string // all or chosen
	Products       map[string]bool
	Variants       map[string]bool
	MinOrderPaise  int64
	MaxUses        *int
	MaxPerPerson   int
	StartsAt       *time.Time
	EndsAt         *time.Time
	FirstOrderOnly bool
	// ForCustomer is the one shopper the code is kept for (Mission Control, 9 Dec 2026); "" for everyone.
	ForCustomer string
	// Own is each product's own saving on a code with one on each (AppliesTo "each"), by size id or product id.
	Own map[string]Saving
}

// Saving is one product's own saving: Kind percent (Value in basis points) or flat (Value in paise off each piece).
type Saving struct {
	Kind  string
	Value int64
}

// own is the saving a code with one on each product gives this piece: its size's, else its product's.
func (c Code) own(p Piece) (Saving, bool) {
	if s, ok := c.Own[p.VariantID]; ok && p.VariantID != "" {
		return s, true
	}
	s, ok := c.Own[p.ProductID]
	return s, ok
}

// Piece is a bag line as a code sees it: today's price for one, and how many.
type Piece struct {
	ProductID string
	VariantID string
	UnitPaise int64
	Quantity  int
}

// Clean turns what a shopper typed into a code's text: upper case, no spaces. "" when it cannot be a code.
func Clean(typed string) string {
	t := strings.ToUpper(strings.Join(strings.Fields(typed), ""))
	if len(t) < 4 || len(t) > 24 {
		return ""
	}
	for i, r := range t {
		alnum := (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
		if !alnum && (r != '-' || i == 0 || i == len(t)-1) {
			return ""
		}
	}
	return t
}

// Covers says whether the code takes something off this piece.
func (c Code) Covers(p Piece) bool {
	if c.AppliesTo == "each" {
		_, ok := c.own(p)
		return ok
	}
	return c.AppliesTo == "all" || c.Products[p.ProductID] || c.Variants[p.VariantID]
}

// Running says whether the code works at this moment (its dates); a code outside them reads as unknown.
func (c Code) Running(now time.Time) bool {
	return (c.StartsAt == nil || !now.Before(*c.StartsAt)) && (c.EndsAt == nil || now.Before(*c.EndsAt))
}

// most is what a line may give at most: everything but ₹1 a piece, in whole rupees a piece, so every piece's price
// with the code stays whole rupees above ₹1.
func most(p Piece) int64 {
	if p.UnitPaise <= Rupee || p.Quantity < 1 {
		return 0
	}
	return (p.UnitPaise - Rupee) / Rupee * Rupee * int64(p.Quantity)
}

// Savings is each line's saving and the total, in whole rupees. Lines the code does not cover save nothing. The
// minimum bag, dates and limits are checked by Refusal and at Pay; this only works out the money.
func Savings(c Code, lines []Piece) ([]int64, int64) {
	per := make([]int64, len(lines))
	var total int64
	if c.AppliesTo == "each" {
		// Each piece its own: a percent off it, or rupees off each piece, rounded down to whole rupees and kept within it.
		for i, p := range lines {
			s, ok := c.own(p)
			if !ok || p.Quantity < 1 {
				continue
			}
			each := s.Value / Rupee * Rupee
			if s.Kind == "percent" {
				each = p.UnitPaise * s.Value / 10000 / Rupee * Rupee
			}
			per[i] = min(each*int64(p.Quantity), most(p))
			total += per[i]
		}
		return per, total
	}
	switch c.Kind {
	case "percent":
		for i, p := range lines {
			if !c.Covers(p) || p.Quantity < 1 {
				continue
			}
			each := p.UnitPaise * c.Value / 10000 / Rupee * Rupee // rounded down to whole rupees
			s := min(each*int64(p.Quantity), most(p))
			per[i], total = s, total+s
		}
	case "flat":
		var value, room int64
		for _, p := range lines {
			if c.Covers(p) && p.Quantity >= 1 {
				value += p.UnitPaise * int64(p.Quantity)
				room += most(p)
			}
		}
		amount := min(c.Value/Rupee*Rupee, room)
		if amount <= 0 || value <= 0 {
			return per, 0
		}
		// Shared by value, each share rounded down to whole rupees and kept within its line...
		for i, p := range lines {
			if !c.Covers(p) || p.Quantity < 1 {
				continue
			}
			share := amount * (p.UnitPaise * int64(p.Quantity)) / value / Rupee * Rupee
			per[i] = min(share, most(p))
			total += per[i]
		}
		// ...and the rupees left over go to the dearest pieces first, as far as each can take.
		order := make([]int, 0, len(lines))
		for i, p := range lines {
			if c.Covers(p) && p.Quantity >= 1 {
				order = append(order, i)
			}
		}
		sort.SliceStable(order, func(a, b int) bool { return lines[order[a]].UnitPaise > lines[order[b]].UnitPaise })
		for _, i := range order {
			left := amount - total
			if left <= 0 {
				break
			}
			add := min(left, most(lines[i])-per[i])
			if add > 0 {
				per[i] += add
				total += add
			}
		}
	}
	return per, total
}

// Words a shopper reads when a code gives nothing. Unknown, not started, ended and switched off read the same, so
// upcoming codes cannot be found by trying.
const (
	WordsUnknown   = "That code does not work. Check the letters, or it may have ended."
	WordsNotHere   = "This code is for other pieces, so nothing in your bag is lower."
	WordsUsedUp    = "This code has been used up."
	WordsYoursUsed = "You have already used this code."
	WordsFirstOnly = "This code is for a first order."
	WordsNotYours  = "This code is kept for another account."
)

// MinimumWords is the refusal for a bag below the code's minimum, with the amount.
func MinimumWords(minPaise int64, rupees func(int64) string) string {
	return "This code is for a bag of " + rupees(minPaise) + " or more."
}

// Refusal is why the code gives nothing on this bag today ("" when it applies): dates, the minimum bag at sale
// prices, and whether it covers anything here. Uses and first order are checked under a lock at Pay.
func Refusal(c Code, lines []Piece, now time.Time, rupees func(int64) string) string {
	if !c.Running(now) {
		return WordsUnknown
	}
	var bag int64
	covered := false
	for _, p := range lines {
		bag += p.UnitPaise * int64(p.Quantity)
		covered = covered || (c.Covers(p) && most(p) > 0)
	}
	if bag < c.MinOrderPaise {
		return MinimumWords(c.MinOrderPaise, rupees)
	}
	if !covered {
		return WordsNotHere
	}
	return ""
}

// Apply is a code on some pieces, the one rule the bag and checkout share: each piece's saving and the total, or, in
// the shopper's words, why it gives nothing here (dates, the minimum bag, nothing covered, a saving that rounds to
// nothing). Uses and first order are checked under a lock at Pay.
func Apply(c Code, pieces []Piece, now time.Time, rupees func(int64) string) ([]int64, int64, string) {
	if why := Refusal(c, pieces, now, rupees); why != "" {
		return nil, 0, why
	}
	per, total := Savings(c, pieces)
	if total == 0 { // a tiny price where the saving rounds to nothing: no use is taken for nothing
		return nil, 0, WordsNotHere
	}
	return per, total, ""
}
