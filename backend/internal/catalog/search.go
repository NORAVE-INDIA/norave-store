package catalog

import (
	"cmp"
	"context"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/understand"
)

// Search limits: the text, and how many products one answer holds.
const (
	minSearchLen   = 2
	maxSearchLen   = 160 // a whole spoken sentence: "black boots for a wedding, size 32, under five thousand"
	defaultSearch  = 8
	maxSearchLimit = 24
)

// SearchResponse is the payload of GET /v1/search.
type SearchResponse struct {
	Query       string          `json:"query"`
	Products    []Card          `json:"products"`
	Collections []CollectionRef `json:"collections"`
	Total       int             `json:"total"`
	// Corrected is the words the answer is for when the shopper's own found nothing ("blak belt": "black belt").
	Corrected string `json:"corrected,omitempty"`
	// Understood is what a search was read as; absent when a short one matched the pieces' own words.
	Understood *Understood `json:"understood,omitempty"`
	// For is the side the answer is for: the one asked for, or the one the shopper's words name. Empty for the whole store.
	For Side `json:"for,omitempty"`
	// OtherSide is how many pieces of the other side fit as well, and OtherProducts are they, only when this side has none.
	OtherSide     int    `json:"other_side"`
	OtherProducts []Card `json:"other_products"`
}

// give fills the answer from the pieces found, best first: this side's up to limit, and the other side's when this
// one has nothing, so a search is never an empty page while the store does have the piece.
func (r *SearchResponse) give(found []item, side Side, limit int) {
	mine, theirs := side.split(found)
	r.For, r.Total, r.OtherSide = side, len(mine), len(theirs)
	r.Products, r.OtherProducts = cardsOf(mine, limit), []Card{}
	if len(mine) == 0 {
		r.OtherProducts = cardsOf(theirs, limit)
	}
}

func cardsOf(items []item, limit int) []Card {
	out := make([]Card, 0, min(limit, len(items)))
	for _, it := range items[:min(limit, len(items))] {
		out = append(out, it.card)
	}
	return out
}

// NormaliseSearch trims the text and collapses inner spaces. ok is false when it is not 2 to 160 characters.
func NormaliseSearch(q string) (string, bool) {
	q = strings.Join(strings.Fields(q), " ")
	n := utf8.RuneCountInString(q)
	return q, n >= minSearchLen && n <= maxSearchLen
}

// Search answers a short search (already normalised): by the pieces' own words first (short), in any order and with
// slips mended, then as the wishes a long search is read into ("red belt", "boots sale", "deals"). With offers, only
// the pieces on sale. sent writes the search down for Mission Control, as Find does.
func (s *Service) Search(ctx context.Context, q string, side Side, limit int, offers, sent bool) (SearchResponse, error) {
	d, err := s.findData(ctx)
	if err != nil {
		return SearchResponse{}, err
	}
	asked, mended := q, ""
	kept, colls := d.short(q)
	if len(kept)+len(colls) == 0 {
		if mended = d.spell.Mend(q); mended != "" {
			asked = mended
			kept, colls = d.short(mended)
		}
	}
	out := SearchResponse{Query: q, Collections: colls}
	u := &Understood{By: understand.ByWords, Words: wordsOf(asked), Collections: []CollectionRef{}, Colours: []string{}, Sizes: []string{}, Dropped: []string{}}
	if len(kept)+len(colls) == 0 {
		ask := d.known(understand.Words(asked, d.vocab))
		ask.Offers = ask.Offers || offers && !ask.Empty()
		var dropped []string
		kept, dropped = d.find(ask)
		// Words alone show no chips: the page says the same thing in its title.
		if len(kept) > 0 && (len(ask.Words) == 0 || len(ask.Collections)+len(ask.Colours)+len(ask.Sizes) > 0 || ask.Offers || ask.Ready || ask.Sort != "" || len(dropped) > 0) {
			u = d.understood(ask, understand.ByWords, dropped)
			out.Understood, out.Collections = u, u.Collections
		}
	} else if offers {
		kept = slices.DeleteFunc(kept, func(it item) bool { return it.card.MRPPaise == nil })
	}
	out.give(kept, saidSide(q, side), limit)
	if len(kept)+len(out.Collections) > 0 {
		out.Corrected = mended
	}
	if sent {
		s.writeReading(ctx, q, understand.Reading{By: understand.ByWords}, out.Total, u, nil)
	}
	return out, nil
}

// maxFoundCollections is how many collections a short search names above its pieces.
const maxFoundCollections = 4

// short finds pieces and collections by their own words: a name that starts with the text, then one that holds it,
// then every word anywhere in the name, the collections, the colours and the sizes. Letters inside a word ("berry")
// count only when nothing fits better, and so does a number no piece knows ("belt 99").
func (d *findData) short(q string) ([]item, []CollectionRef) {
	text := strings.ToLower(q)
	words, numbers := understand.Plain(text)
	kept := d.named(text, append(slices.Clone(words), numbers...))
	if len(kept) == 0 && len(words) > 0 && len(numbers) > 0 {
		kept = d.named(text, words)
	}
	colls := []CollectionRef{}
	for _, c := range d.colls {
		name := strings.ToLower(c.Name)
		if len(colls) < maxFoundCollections && (strings.Contains(name, text) || len(words) > 0 && hasAll(wordsOf(name), words)) {
			colls = append(colls, c)
		}
	}
	return kept, colls
}

// isA is 1 when one of the words is the kind of piece the item is ("belt" for a Leather Belt), else 0.
func (d *findData) isA(it item, words []string) int {
	name := wordsOf(it.card.Name)
	if len(name) > 0 && slices.Contains(words, understand.Stem(name[len(name)-1])) {
		return 1
	}
	return 0
}

// named finds the pieces that hold the words, the best fit first.
func (d *findData) named(text string, words []string) []item {
	tiers := make([][]item, 4)
	for _, it := range d.items {
		name := strings.ToLower(it.card.Name)
		switch {
		case strings.HasPrefix(name, text):
			tiers[0] = append(tiers[0], it)
		case strings.Contains(name, " "+text):
			tiers[1] = append(tiers[1], it)
		case len(words) > 0 && hasAll(d.own[it.id], words):
			tiers[2] = append(tiers[2], it)
		case strings.Contains(name, text):
			tiers[3] = append(tiers[3], it)
		}
	}
	if kept := slices.Concat(tiers[:3]...); len(kept) > 0 {
		// A belt before a gift set that holds one: the last word of a name is what the piece is.
		slices.SortStableFunc(kept, func(a, b item) int { return cmp.Compare(d.isA(b, words), d.isA(a, words)) })
		return kept
	}
	return tiers[3]
}
