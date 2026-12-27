package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/understand"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// The search that reads a long sentence (owner, 10 Dec 2026): "black boots for a wedding, size 32" becomes the
// store's own filters (understand), then every live piece is matched here in memory, ranked, and when nothing fits
// every wish, the search lets go of one wish at a time (size, then price, then colour, then stock) and says which.

// Reader reads a long search into filters. *understand.Reader satisfies it; nil reads with the plain rules.
type Reader interface {
	Read(ctx context.Context, text string, v understand.Vocab, ai bool) understand.Reading
}

// WithReader lets Groq read long searches.
func (s *Service) WithReader(r Reader) *Service {
	s.reader = r
	return s
}

// SearchLog writes down how a sent search was read, for Mission Control's Shop search card. *dbq.Queries satisfies it.
type SearchLog interface {
	InsertSearchReading(ctx context.Context, arg dbq.InsertSearchReadingParams) error
}

// WithSearchLog writes down every search sent to be read with Groq; nil writes none.
func (s *Service) WithSearchLog(l SearchLog) *Service {
	s.searchLog = l
	return s
}

// LongSearch is a search of three words or more: it is read into filters instead of matched as a name.
func LongSearch(q string) bool { return len(strings.Fields(q)) >= 3 }

// Understood is what the search read, for the store to show as chips. Dropped names the wishes let go because
// nothing fitted them all: sizes, price, colours, ready or words.
type Understood struct {
	By          string          `json:"by"`
	Words       []string        `json:"words"`
	Collections []CollectionRef `json:"collections"`
	Colours     []string        `json:"colours"`
	Sizes       []string        `json:"sizes"`
	MinPaise    *int64          `json:"min_price_paise"`
	MaxPaise    *int64          `json:"max_price_paise"`
	Offers      bool            `json:"offers"`
	Ready       bool            `json:"ready"`
	Occasion    string          `json:"occasion"`
	Sort        string          `json:"sort"`
	Dropped     []string        `json:"dropped"`
}

// Droppable are the parts a shopper may take away from a search (the chips' close buttons), by Understood's names.
var Droppable = map[string]bool{"collections": true, "colours": true, "sizes": true, "price": true, "offers": true, "ready": true, "occasion": true, "sort": true, "words": true}

// findData is every live piece ready to match, kept in the cache.
type findData struct {
	items []item
	words map[string][]string        // product id → lowercase words of its name, words and collections
	own   map[string][]string        // product id → the same without its description, with its colours and sizes
	in    map[string]map[string]bool // product id → its collections' slugs
	kind  map[string]string          // collection slug → the stem of the last word of its name ("Cowboy Boots": boot)
	kinds map[string]bool            // every kind of piece on sale, the stem of each piece's last name word ("Felt Hat": hat)
	names map[string]string          // collection slug → name
	colls []CollectionRef            // every collection, in the owner's order
	vocab understand.Vocab
	spell *understand.Speller
}

// findData is every live piece ready to match, from the cache when it can; every search shares it.
func (s *Service) findData(ctx context.Context) (*findData, error) {
	return readcache.Load(ctx, s.cache, readcache.FindKey, readcache.Fixed[*findData](readcache.ProductListTag, readcache.CollectionsTag, readcache.SiteTag),
		readcache.DefaultTTL, s.loadFind)
}

// Find reads a long search, drops the parts the shopper took away, and returns up to limit pieces. offers is the
// search page's own Offers chip; ai lets Groq read the words.
func (s *Service) Find(ctx context.Context, q string, limit int, offers, ai bool, drop []string) (SearchResponse, error) {
	d, err := s.findData(ctx)
	if err != nil {
		return SearchResponse{}, err
	}
	text := q
	if mended := d.spell.Mend(q); mended != "" {
		text = mended
	}
	rd := understand.Reading{Ask: understand.Words(text, d.vocab), By: understand.ByWords}
	if s.reader != nil {
		rd = s.reader.Read(ctx, text, d.vocab, ai)
	} else if ai {
		rd.FellBack = understand.NoKey
	}
	a := d.ownWord(d.known(without(rd.Ask, drop)))
	a.Offers = a.Offers || offers

	out := SearchResponse{Query: q, Products: []Card{}, Collections: []CollectionRef{}}
	kept, dropped := d.find(a)
	out.Total = len(kept)
	for _, it := range kept[:min(limit, len(kept))] {
		out.Products = append(out.Products, it.card)
	}
	u := d.understood(a, rd.By, dropped)
	out.Collections = u.Collections
	out.Understood = u
	if ai {
		s.writeReading(ctx, q, rd, out.Total, u, drop)
	}
	return out, nil
}

// understood is a reading as the store shows it.
func (d *findData) understood(a understand.Ask, by string, dropped []string) *Understood {
	u := &Understood{By: by, Words: orEmpty(a.Words), Collections: []CollectionRef{}, Colours: orEmpty(a.Colours), Sizes: orEmpty(a.Sizes),
		Offers: a.Offers, Ready: a.Ready, Occasion: a.Occasion, Sort: a.Sort, Dropped: dropped}
	for _, slug := range a.Collections {
		u.Collections = append(u.Collections, CollectionRef{Slug: slug, Name: d.names[slug]})
	}
	if a.MinRupees > 0 {
		u.MinPaise = ptr(a.MinRupees * 100)
	}
	if a.MaxRupees > 0 {
		u.MaxPaise = ptr(a.MaxRupees * 100)
	}
	return u
}

// writeReading writes down one sent search in the background, so the shopper never waits for it. The words lose a
// phone number or an email; no visit or account goes with them.
func (s *Service) writeReading(ctx context.Context, q string, rd understand.Reading, results int, u *Understood, closed []string) {
	if s.searchLog == nil {
		return
	}
	if !s.logCap.take(q + "\x00" + strings.Join(closed, ",")) {
		return
	}
	if visits.LooksPersonal(q) {
		// The reading can hold the number too (as words or a size), so only who read it and what was let go stay.
		q, u = "", &Understood{By: u.By, Dropped: u.Dropped}
	}
	understood, err := json.Marshal(u)
	if err != nil {
		slog.WarnContext(ctx, "Could not write down how a search was read", "error", err)
		return
	}
	arg := dbq.InsertSearchReadingParams{Words: q, ReadBy: rd.By, GroqCalled: rd.Called, FellBack: rd.FellBack, Model: rd.Model,
		DurationMs: int32(min(rd.Ms, 60_000)), Results: int32(min(results, 1_000_000)), //nolint:gosec // both capped just above
		Understood: understood, Closed: orEmpty(closed)}
	ctx = context.WithoutCancel(ctx)
	logging.Go(ctx, "search reading", func() {
		ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if err := s.searchLog.InsertSearchReading(ctx, arg); err != nil {
			slog.WarnContext(ctx, "Could not write down how a search was read", "error", err)
		}
	})
}

// readingsPerMinute caps the search log's writes for the whole store, so a script sending searches cannot fill it.
const readingsPerMinute = 120

// sameSearch is how soon the same words and closed chips count as the one search: a double tap, or a page the
// website renders twice while it is being developed.
const sameSearch = 3 * time.Second

// minuteCap counts writes in the current minute and remembers the last one.
type minuteCap struct {
	mu     sync.Mutex
	minute int64
	used   int
	last   string
	lastAt time.Time
}

// take says whether to write this search down: not a repeat of the last one, and under the minute's cap.
func (c *minuteCap) take(key string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := time.Now()
	if key == c.last && now.Sub(c.lastAt) < sameSearch {
		return false
	}
	if m := now.Unix() / 60; m != c.minute {
		c.minute, c.used = m, 0
	}
	if c.used >= readingsPerMinute {
		return false
	}
	c.used++
	c.last, c.lastAt = key, now
	return true
}

func ptr[T any](v T) *T { return &v }

func orEmpty(l []string) []string {
	if l == nil {
		return []string{}
	}
	return l
}

// without takes away the parts the shopper closed.
func without(a understand.Ask, drop []string) understand.Ask {
	for _, part := range drop {
		switch part {
		case "collections":
			a.Collections = nil
		case "colours":
			a.Colours = nil
		case "sizes":
			a.Sizes = nil
		case "price":
			a.MinRupees, a.MaxRupees = 0, 0
		case "offers":
			a.Offers = false
		case "ready":
			a.Ready = false
		case "occasion":
			a.Occasion = ""
		case "sort":
			a.Sort = ""
		case "words":
			a.Words = nil
		}
	}
	return a
}

// known: when the words are all that was read and none is one any piece on sale answers to (its name, description
// or collections), they are talk, not a wish ("hello listening"), and go. One known word keeps them all, so "a red
// leather wallet" in a store with no wallets still finds nothing rather than other leather; beside a piece, colour,
// size or price they stay, and letting go says so ("comfortable black boots").
func (d *findData) known(a understand.Ask) understand.Ask {
	if len(a.Collections)+len(a.Colours)+len(a.Sizes) > 0 || a.MinRupees > 0 || a.MaxRupees > 0 || a.Offers || a.Ready || a.Sort != "" {
		return a
	}
	for _, w := range a.Words {
		stem := understand.Stem(w)
		for _, it := range d.items {
			if hasWord(d.words[it.id], stem) {
				return a
			}
		}
	}
	a.Words = nil
	return a
}

// ownWord: when a word names a kind of piece the store sells ("hat") and the chosen collections are another kind
// (Boots, a guess when the store has no Hats collection), the shopper's own word wins and the collections go.
func (d *findData) ownWord(a understand.Ask) understand.Ask {
	if len(a.Collections) == 0 {
		return a
	}
	for _, w := range a.Words {
		stem := understand.Stem(w)
		if !d.kinds[stem] {
			continue
		}
		same := false
		for _, slug := range a.Collections {
			same = same || d.kind[slug] == stem
		}
		if !same {
			a.Collections = nil
			return a
		}
	}
	return a
}

// letGo is the order wishes are let go when nothing fits them all: the size first (often a guess, or a size the
// store does not sell), then the price, then the colour, then stock. The piece itself and the offers are never let go.
var letGo = []struct {
	name string
	off  func(a *understand.Ask) bool // clears the wish; false when it was not asked
}{
	{"sizes", func(a *understand.Ask) bool { had := len(a.Sizes) > 0; a.Sizes = nil; return had }},
	{"price", func(a *understand.Ask) bool {
		had := a.MinRupees > 0 || a.MaxRupees > 0
		a.MinRupees, a.MaxRupees = 0, 0
		return had
	}},
	{"colours", func(a *understand.Ask) bool { had := len(a.Colours) > 0; a.Colours = nil; return had }},
	{"ready", func(a *understand.Ask) bool { had := a.Ready; a.Ready = false; return had }},
	// Extra words ("comfortable black boots") only while the kind of piece is known; a piece the store does not sell
	// ("a leather wallet") finds nothing rather than other leather.
	{"words", func(a *understand.Ask) bool {
		had := len(a.Words) > 0 && len(a.Collections) > 0
		if had {
			a.Words = nil
		}
		return had
	}},
}

// find matches every piece. When nothing fits, it lets go of the one wish that brings pieces back, in letGo's order;
// failing that, of wishes one after another until something fits. When nothing fits even then, nothing was let go.
func (d *findData) find(a understand.Ask) ([]item, []string) {
	if a.Empty() {
		return nil, []string{}
	}
	if kept := d.match(a); len(kept) > 0 {
		return kept, []string{}
	}
	for _, w := range letGo {
		one := a
		if w.off(&one) {
			if kept := d.match(one); len(kept) > 0 {
				return kept, []string{w.name}
			}
		}
	}
	dropped := []string{}
	for _, w := range letGo {
		if w.off(&a) {
			dropped = append(dropped, w.name)
			if kept := d.match(a); len(kept) > 0 {
				return kept, dropped
			}
		}
	}
	return nil, []string{}
}

// match keeps the pieces that fit every wish (every word included), ranked: the occasion first, then the pieces that
// are the kind asked for (a belt before a gift set that holds one), then the owner's order, unless a price sort was asked.
func (d *findData) match(a understand.Ask) []item {
	q := CollectionQuery{Sizes: a.Sizes, Colours: a.Colours, Available: a.Ready, Offers: a.Offers, MinPaise: a.MinRupees * 100, MaxPaise: a.MaxRupees * 100}
	stems := make([]string, 0, len(a.Words))
	for _, w := range a.Words {
		stems = append(stems, understand.Stem(w))
	}
	occasion := understand.Stem(a.Occasion)
	kinds := append(slices.Clone(stems), wordsOf(strings.Join(a.Collections, " "))...)
	type scored struct {
		it    item
		score int
	}
	var out []scored
	for _, it := range d.items {
		words := d.words[it.id]
		if len(a.Collections) > 0 && !d.inAny(it.id, words, a.Collections) {
			continue
		}
		if !hasAll(words, stems) {
			continue
		}
		if !it.matches(q) {
			continue
		}
		score := d.isA(it, kinds)
		if occasion != "" && hasWord(words, occasion) {
			score += 2
		}
		out = append(out, scored{it, score})
	}
	sort.SliceStable(out, func(i, j int) bool {
		pi, pj := out[i].it.card.PricePaise, out[j].it.card.PricePaise
		switch {
		case a.Sort == understand.SortPriceAsc && pi != pj:
			return pi < pj
		case a.Sort == understand.SortPriceDesc && pi != pj:
			return pi > pj
		case a.Sort == "" && out[i].score != out[j].score:
			return out[i].score > out[j].score
		}
		return out[i].it.pos < out[j].it.pos
	})
	items := make([]item, len(out))
	for i, s := range out {
		items[i] = s.it
	}
	return items
}

// inAny: the piece sits in one of the collections, or its own words name their kind (a "Felt Hat" outside Hats is
// still a hat).
func (d *findData) inAny(id string, words []string, slugs []string) bool {
	for _, slug := range slugs {
		if d.in[id][slug] || (d.kind[slug] != "" && hasWord(words, d.kind[slug])) {
			return true
		}
	}
	return false
}

func hasAll(words, stems []string) bool {
	for _, s := range stems {
		if !hasWord(words, s) {
			return false
		}
	}
	return true
}

// hasWord: one of the words starts with the stem ("boot" finds "boots", never "that" for "hat"). A number is matched
// whole, so 9 is not 90.
func hasWord(words []string, stem string) bool {
	number := stem != "" && stem[0] <= '9'
	for _, w := range words {
		if w == stem || !number && strings.HasPrefix(w, stem) {
			return true
		}
	}
	return false
}

func wordsOf(texts ...string) []string {
	var out []string
	for _, t := range texts {
		out = append(out, strings.FieldsFunc(strings.ToLower(t), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })...)
	}
	return out
}

// otherNames are what shoppers call a piece, as the team wrote them in Mission Control, else the built-in list.
func (s *Service) otherNames(ctx context.Context) map[string]string {
	text, err := s.store.GetSearchNames(ctx)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		slog.WarnContext(ctx, "The other names for a piece could not be read, search uses its own list", "error", err)
	}
	if strings.TrimSpace(text) == "" {
		text = understand.DefaultNames
	}
	return understand.Names(text)
}

func (s *Service) loadFind(ctx context.Context) (*findData, error) {
	shop, err := s.shopData(ctx)
	if err != nil {
		return nil, err
	}
	colls, err := s.Collections(ctx)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	rows, err := s.store.ListCatalogProducts(ctx, dbq.ListCatalogProductsParams{PageSize: shopCap})
	if err != nil {
		return nil, fmt.Errorf("list products for search: %w", err)
	}
	members, err := s.store.ListCollectionMembers(ctx)
	if err != nil {
		return nil, fmt.Errorf("list collection members: %w", err)
	}
	d := &findData{items: shop.items, words: map[string][]string{}, own: map[string][]string{}, in: map[string]map[string]bool{}, kind: map[string]string{},
		kinds: map[string]bool{}, names: map[string]string{}, vocab: understand.Vocab{Colours: shop.colours, Sizes: shop.sizes}}
	for _, c := range colls.Collections {
		d.names[c.Slug] = c.Name
		d.colls = append(d.colls, CollectionRef{Slug: c.Slug, Name: c.Name})
		if f := strings.Fields(c.Name); len(f) > 0 {
			d.kind[c.Slug] = understand.Stem(f[len(f)-1])
		}
		if c.Count > 0 {
			d.vocab.Collections = append(d.vocab.Collections, understand.Named{Slug: c.Slug, Name: c.Name})
		}
	}
	var described []string
	for _, r := range rows {
		id := uuidString(r.ID)
		name, desc := wordsOf(str(r.Name)), wordsOf(str(r.Description))
		described = append(described, desc...)
		d.words[id] = append(slices.Clone(name), desc...)
		d.own[id] = name
		if len(name) > 0 {
			d.kinds[understand.Stem(name[len(name)-1])] = true
		}
	}
	for _, m := range members {
		id := uuidString(m.ProductID)
		if d.in[id] == nil {
			d.in[id] = map[string]bool{}
		}
		d.in[id][str(m.Slug)] = true
		name := wordsOf(str(m.Name))
		d.words[id] = append(d.words[id], name...)
		d.own[id] = append(d.own[id], name...)
	}
	var own []string
	for _, it := range d.items {
		own = append(own, d.own[it.id]...)
		for _, f := range it.facts {
			colour := wordsOf(f.colour)
			own = append(own, colour...)
			d.own[it.id] = append(append(d.own[it.id], colour...), wordsOf(f.size)...)
		}
	}
	for _, c := range d.colls {
		own = append(own, wordsOf(c.Name)...)
	}
	d.spell = understand.NewSpeller(own, d.kinds, described, s.otherNames(ctx))
	return d, nil
}
