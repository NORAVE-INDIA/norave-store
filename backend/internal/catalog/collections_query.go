package catalog

import (
	"encoding/base64"
	"encoding/json"
	"math"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Sorts a category page offers.
const (
	SortFeatured  = "featured"
	SortPriceAsc  = "price_asc"
	SortPriceDesc = "price_desc"

	maxFilterValues = 12
	maxFilterLen    = 40
	// maxRupees bounds a price filter: far above any piece, small enough that paise never overflow.
	maxRupees = 10_000_000
)

// discountSteps are the "% off or more" choices a page offers, each only when a piece reaches it.
var discountSteps = []int{10, 25, 50}

// CollectionQuery is what a shopper asked of a category page, already checked.
type CollectionQuery struct {
	Sort      string
	Sizes     []string
	Colours   []string
	Available bool
	// Offers keeps only pieces on sale: the card shows an MRP above the price.
	Offers bool
	// MinPaise and MaxPaise bound the card's starting price; 0 is no bound.
	MinPaise, MaxPaise int64
	// States keeps only pieces in these sell states (ready, preorder, notify); empty keeps all.
	States []string
	// Discount keeps only pieces at least this many percent below their MRP; 0 keeps all.
	Discount int
	// For is the side of the store asked for; empty is the whole store.
	For    Side
	Cursor string
	Limit  int
}

// ParseCollectionQuery checks the query text. The map holds one message per bad field, empty when all is well.
func ParseCollectionQuery(v url.Values) (CollectionQuery, map[string]string) {
	q := CollectionQuery{Sort: SortFeatured, Limit: defaultLimit, For: ParseSide(v), Cursor: v.Get("cursor")}
	bad := map[string]string{}
	switch s := v.Get("sort"); s {
	case "", SortFeatured:
	case SortPriceAsc, SortPriceDesc:
		q.Sort = s
	default:
		bad["sort"] = "Use featured, price_asc or price_desc."
	}
	var ok bool
	if q.Sizes, ok = filterValues(v["size"]); !ok {
		bad["size"] = "Use up to 12 sizes, each 1 to 40 characters."
	}
	if q.Colours, ok = filterValues(v["colour"]); !ok {
		bad["colour"] = "Use up to 12 colours, each 1 to 40 characters."
	}
	if q.Available, ok = switchOn(v.Get("available")); !ok {
		bad["available"] = "Use 1 or true."
	}
	if q.Offers, ok = switchOn(v.Get("offers")); !ok {
		bad["offers"] = "Use 1 or true."
	}
	if q.MinPaise, ok = rupees(v.Get("min_price")); !ok {
		bad["min_price"] = "Use a whole number of rupees."
	}
	if q.MaxPaise, ok = rupees(v.Get("max_price")); !ok {
		bad["max_price"] = "Use a whole number of rupees."
	}
	if q.MinPaise > 0 && q.MaxPaise > 0 && q.MinPaise > q.MaxPaise {
		bad["max_price"] = "Use a top price at or above the lowest."
	}
	if q.States, ok = filterValues(v["state"]); !ok || !allStates(q.States) {
		bad["state"] = "Use ready, preorder or notify."
	}
	if d := v.Get("discount"); d != "" {
		n, err := strconv.Atoi(d)
		if err != nil || n < 1 || n > 90 {
			bad["discount"] = "Use a whole number from 1 to 90."
		} else {
			q.Discount = n
		}
	}
	if l := v.Get("limit"); l != "" {
		n, err := strconv.Atoi(l)
		if err != nil || n < 1 || n > maxLimit {
			bad["limit"] = "Use a whole number from 1 to 48."
		} else {
			q.Limit = n
		}
	}
	return q, bad
}

// switchOn reads an on or off filter: empty, 0 or false is off, 1 or true is on, anything else is not valid.
func switchOn(s string) (on, ok bool) {
	switch s {
	case "", "0", "false":
		return false, true
	case "1", "true":
		return true, true
	}
	return false, false
}

// rupees reads a whole rupee price as paise: empty is no bound.
func rupees(s string) (int64, bool) {
	if s == "" {
		return 0, true
	}
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || n < 0 || n > maxRupees {
		return 0, false
	}
	return n * 100, true
}

func allStates(in []string) bool {
	for _, s := range in {
		if s != SellReady && s != SellPreorder && s != SellNotify {
			return false
		}
	}
	return true
}

// discountOf is how many whole percent the card's starting price is below its MRP.
func discountOf(c Card) int {
	if c.MRPPaise == nil || *c.MRPPaise <= c.PricePaise {
		return 0
	}
	return int((*c.MRPPaise - c.PricePaise) * 100 / *c.MRPPaise)
}

func filterValues(in []string) ([]string, bool) {
	if len(in) > maxFilterValues {
		return nil, false
	}
	out := make([]string, 0, len(in))
	for _, s := range in {
		s = strings.TrimSpace(s)
		if n := utf8.RuneCountInString(s); n < 1 || n > maxFilterLen {
			return nil, false
		}
		out = append(out, s)
	}
	return out, true
}

// matches reports whether the product fits the offers switch, the price span, the sell states and the discount, and
// one of its variants fits the size set, the colour set and the stock switch.
func (it item) matches(q CollectionQuery) bool {
	p := it.card.PricePaise
	if (q.Offers && it.card.MRPPaise == nil) || (q.MinPaise > 0 && p < q.MinPaise) || (q.MaxPaise > 0 && (p > q.MaxPaise || p == 0)) ||
		(len(q.States) > 0 && !slices.Contains(q.States, it.card.SellState)) || discountOf(it.card) < q.Discount {
		return false
	}
	for _, f := range it.facts {
		if (len(q.Sizes) == 0 || containsFold(q.Sizes, f.size)) &&
			(len(q.Colours) == 0 || containsFold(q.Colours, f.colour)) &&
			(!q.Available || !f.soldOut) {
			return true
		}
	}
	return false
}

func containsFold(set []string, v string) bool {
	for _, s := range set {
		if strings.EqualFold(s, v) {
			return true
		}
	}
	return false
}

// before reports whether a sorts ahead of b under the sort.
func before(sortBy string, a, b sortKey) bool {
	switch sortBy {
	case SortPriceAsc:
		if a.v != b.v {
			return a.v < b.v
		}
	case SortPriceDesc:
		if a.v != b.v {
			return a.v > b.v
		}
	default:
		if a.v != b.v {
			return a.v < b.v
		}
		return a.id < b.id
	}
	if a.name != b.name {
		return a.name < b.name
	}
	return a.id < b.id
}

// sortKey is the value an item sorts by: its place for featured, its starting price for the price sorts.
type sortKey struct {
	v    int64
	name string
	id   string
}

func keyOf(sortBy string, it item) sortKey {
	k := sortKey{v: int64(it.pos), name: it.card.Name, id: it.id}
	if sortBy != SortFeatured {
		k.v = it.card.PricePaise
		if k.v == 0 && sortBy == SortPriceAsc {
			k.v = math.MaxInt64 // no price yet (Coming soon): after the priced pieces, whichever way they run
		}
	}
	return k
}

type cursorV2 struct {
	Sort string `json:"s"`
	V    int64  `json:"v"`
	Name string `json:"n"`
	ID   string `json:"i"`
}

func encodeCollectionCursor(sortBy string, k sortKey) string {
	b, _ := json.Marshal(cursorV2{Sort: sortBy, V: k.v, Name: k.name, ID: k.id})
	return base64.RawURLEncoding.EncodeToString(b)
}

// decodeCollectionCursor fails for text we did not make, and for a cursor made under another sort.
func decodeCollectionCursor(s, sortBy string) (sortKey, error) {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return sortKey{}, errBadCursor
	}
	var c cursorV2
	if err := json.Unmarshal(raw, &c); err != nil || c.ID == "" || c.Sort != sortBy {
		return sortKey{}, errBadCursor
	}
	return sortKey{v: c.V, name: c.Name, id: c.ID}, nil
}

// page keeps the side asked for, filters, sorts and cuts one page out of the collection. It never changes d.
func (d *collectionData) page(q CollectionQuery) (CollectionPage, error) {
	var start sortKey
	if q.Cursor != "" {
		k, err := decodeCollectionCursor(q.Cursor, q.Sort)
		if err != nil {
			return CollectionPage{}, err
		}
		start = k
	}
	d, theirs := d.forSide(q.For)
	kept := make([]item, 0, len(d.items))
	for _, it := range d.items {
		if it.matches(q) {
			kept = append(kept, it)
		}
	}
	sort.SliceStable(kept, func(i, j int) bool { return before(q.Sort, keyOf(q.Sort, kept[i]), keyOf(q.Sort, kept[j])) })
	from := 0
	if q.Cursor != "" {
		from = sort.Search(len(kept), func(i int) bool { return before(q.Sort, start, keyOf(q.Sort, kept[i])) })
	}
	end := from + q.Limit
	next := ""
	if end < len(kept) {
		next = encodeCollectionCursor(q.Sort, keyOf(q.Sort, kept[end-1]))
	} else {
		end = len(kept)
	}
	out := CollectionPage{Collection: d.head, Products: make([]Card, 0, end-from), NextCursor: next, Total: len(kept),
		Sizes: d.sizes, Colours: d.colours, PriceMinPaise: d.priceMin, PriceMaxPaise: d.priceMax, States: d.states, Discounts: d.discounts}
	for _, it := range theirs {
		if it.matches(q) {
			out.OtherSide++
		}
	}
	for _, it := range kept[from:end] {
		out.Products = append(out.Products, it.card)
	}
	return out, nil
}

// optionsOf lists every size and colour in the products, in first appearance order, and puts the sizes in order.
func optionsOf(items []item) (sizes, colours []string) {
	sizes, colours = []string{}, []string{}
	seenS, seenC := map[string]bool{}, map[string]bool{}
	for _, it := range items {
		for _, f := range it.facts {
			if s := strings.TrimSpace(f.size); s != "" && !seenS[s] {
				seenS[s] = true
				sizes = append(sizes, s)
			}
			if c := strings.TrimSpace(f.colour); c != "" && !seenC[c] {
				seenC[c] = true
				colours = append(colours, c)
			}
		}
	}
	return orderSizes(sizes), colours
}

// spanOf finds the lowest and highest starting price, the sell states in their fixed order, and the discount steps
// that at least one piece reaches.
func spanOf(items []item) (lo, hi int64, states []string, discounts []int) {
	states, discounts = []string{}, []int{}
	seen := map[string]bool{}
	top := 0
	for _, it := range items {
		p := it.card.PricePaise
		if p > 0 && (lo == 0 || p < lo) { // a piece with no price yet has no place on the scale
			lo = p
		}
		hi = max(hi, p)
		seen[it.card.SellState] = true
		top = max(top, discountOf(it.card))
	}
	for _, s := range []string{SellReady, SellPreorder, SellNotify} {
		if seen[s] {
			states = append(states, s)
		}
	}
	for _, d := range discountSteps {
		if top >= d {
			discounts = append(discounts, d)
		}
	}
	return lo, hi, states, discounts
}

var numberSizeRe = regexp.MustCompile(`^(?:[A-Za-z]{1,4}\s*)?(\d+(?:\.\d+)?)$`)

var letterRank = map[string]int{"XXS": 0, "XS": 1, "S": 2, "M": 3, "L": 4, "XL": 5, "XXL": 6, "XXXL": 7}

// orderSizes puts number sizes first (each prefix like UK or EU as its own scale, then plain numbers), then letter sizes on the
// ladder (XS, S, M ...), then any other words in the order they first came. One collection is usually one kind;
// the shop page mixes belts, boots and hats, so each kind keeps its own order.
func orderSizes(in []string) []string {
	type ranked struct {
		s      string
		group  int
		prefix string // UK, EU ...; empty for a plain number
		key    float64
	}
	rs := make([]ranked, len(in))
	for i, s := range in {
		switch m := numberSizeRe.FindStringSubmatch(s); {
		case m != nil:
			n, _ := strconv.ParseFloat(m[1], 64)
			rs[i] = ranked{s, 0, strings.ToUpper(strings.TrimSpace(strings.TrimSuffix(s, m[1]))), n}
		default:
			if r, ok := letterRank[strings.ToUpper(s)]; ok {
				rs[i] = ranked{s, 1, "", float64(r)}
			} else {
				rs[i] = ranked{s, 2, "", float64(i)}
			}
		}
	}
	sort.SliceStable(rs, func(a, b int) bool {
		if rs[a].group != rs[b].group {
			return rs[a].group < rs[b].group
		}
		if pa, pb := rs[a].prefix, rs[b].prefix; pa != pb {
			// Prefixed scales first, by name, then plain numbers.
			return pb == "" || (pa != "" && pa < pb)
		}
		return rs[a].key < rs[b].key
	})
	out := make([]string, len(rs))
	for i, r := range rs {
		out[i] = r.s
	}
	return out
}
