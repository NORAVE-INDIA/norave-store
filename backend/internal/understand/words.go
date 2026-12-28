// Package understand reads a long search ("black boots for a wedding, size 9, under 5k") into the store's own filters
// (owner, 10 Dec 2026). Groq reads it when it can (Reader); Words reads it with plain rules when Groq is off, out of
// credit, over its limit or slow, so the search always works and only understands a little less.
package understand

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// Named is a live collection as the search reads it.
type Named struct{ Slug, Name string }

// Vocab is what the store sells now: the shopper's words are read against it.
type Vocab struct {
	Collections    []Named
	Colours, Sizes []string
}

// Sorts a search may ask for; empty keeps the owner's order.
const (
	SortPriceAsc  = "price_asc"
	SortPriceDesc = "price_desc"
)

// Ask is a long search read into filters. Words are the leftover words that name the piece (lowercase), matched
// against each piece's name, words and collections. Prices are whole rupees, 0 when not asked.
type Ask struct {
	Words                []string
	Collections          []string // slugs from the Vocab
	Colours              []string // the Vocab's spelling when it sells that colour, else the shopper's word
	Sizes                []string // the same
	MinRupees, MaxRupees int64
	Offers, Ready        bool
	Occasion             string
	Sort                 string
}

// Empty is true when nothing in the search could be read.
func (a Ask) Empty() bool {
	return len(a.Words) == 0 && len(a.Collections) == 0 && len(a.Colours) == 0 && len(a.Sizes) == 0 &&
		a.MinRupees == 0 && a.MaxRupees == 0 && !a.Offers && !a.Ready && a.Occasion == ""
}

// Limits on what one search may hold, so neither rules nor Groq can grow an answer.
const (
	maxWords    = 6
	maxValues   = 4
	maxPrice    = 10_000_000 // ₹1 crore: anything above is a misread number
	minPriceAsk = 100        // a "price" under ₹100 is a size or a count, never a price here
)

const money = `(?:rs\.?|inr|₹|rupees?)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazaar|hazar)?`

var (
	rangeRe = regexp.MustCompile(`(?:between\s+)?` + money + `\s*(?:rupees?\s*)?(?:and|to|-)\s*` + money)
	maxRe   = regexp.MustCompile(`(?:under|below|less than|upto|up to|within|max(?:imum)?|not more than|no more than|budget(?: of| is)?|at most)\s*` + money +
		`|` + money + `\s*(?:rupees?\s*)?(?:tak|se kam|or less|or below|and below|max)\b`)
	minRe = regexp.MustCompile(`(?:over|above|more than|at least|min(?:imum)?|starting(?: from| at)?)\s*` + money)
	// A bare amount marked as money ("₹3000", "3k rupees") is the most the shopper will pay.
	bareRe = regexp.MustCompile(`(?:rs\.?|inr|₹)\s*(\d[\d,]*)\s*(k)?|(\d[\d,]*)\s*(k)?\s*(?:rupees?|rs|inr|/-)|\b(\d+)\s*k\b`)
	sizeRe = regexp.MustCompile(`\b(?:size|sz|waist|number)\s*(?:is\s*|of\s*|:\s*)?(uk|eu|us)?\s*(\d{1,2}(?:\.5)?|xxs|xs|s|m|l|xl|xxl|xxxl|2xl|3xl)\b` +
		`|\b(uk|eu|us)\s*(\d{1,2}(?:\.5)?)\b|\b(\d{2})\s*(?:waist|inch(?:es)?)\b|\b(xxs|xs|xl|xxl|xxxl|2xl|3xl)\b`)
)

// Phrases that switch a filter on.
var (
	readyPhrases = []string{"ready to ship", "in stock", "available now", "ships today", "ready"}
	offerWords   = map[string]bool{"sale": true, "sales": true, "offer": true, "offers": true, "discount": true, "discounted": true, "deal": true, "deals": true}
	cheapWords   = map[string]bool{"cheap": true, "cheapest": true, "sasta": true, "saste": true, "sasti": true, "affordable": true, "lowest": true, "budget": true}
	dearWords    = map[string]bool{"expensive": true, "costliest": true, "priciest": true, "mehnga": true, "mehenga": true}
	// Words for colours shoppers say, each turned into the store's colour only when the store sells it.
	colourWords = map[string]string{
		"kaala": "black", "kala": "black", "kaale": "black", "kale": "black", "kaali": "black", "kali": "black",
		"safed": "white", "chitta": "white", "bhura": "brown", "bhure": "brown", "laal": "red", "lal": "red",
		"neela": "blue", "neeli": "blue", "hara": "green", "hari": "green", "peela": "yellow", "grey": "gray", "gray": "grey",
	}
	// Colours shoppers name that the store may not sell yet: kept as asked, so the search can say none is in that colour.
	colourNames = toSet(`black white brown tan beige cream red maroon burgundy wine blue navy green olive grey gray yellow
		mustard pink orange purple gold golden silver khaki camel cognac chocolate coffee nude ivory charcoal rust`)
	// Occasions a shopper names, and the one word kept for each.
	occasions = map[string]string{
		"wedding": "wedding", "weddings": "wedding", "shaadi": "wedding", "shadi": "wedding", "marriage": "wedding", "baraat": "wedding",
		"party": "party", "parties": "party", "office": "office", "work": "office", "formal": "formal", "festive": "festive",
		"festival": "festive", "diwali": "festive", "casual": "casual", "date": "date", "travel": "travel", "riding": "riding",
		"ranch": "ranch", "concert": "concert", "rodeo": "rodeo", "gift": "gift", "birthday": "gift",
	}
	// Words that carry no part of what the shopper wants.
	stopWords = toSet(`a an the i im i'm me my mine we our you your it its is are am be was were will would should could can
		want wanna need needed looking look find show give get got buy purchase order like love please pls kindly some any
		something anything one two pair pairs of for to in on at by with and or but so also just really very too which that
		this these those what where how who there here have has had do does did from up about around approx new good nice
		best great size sized sizes color colour colors colours coloured colored price priced rate cost costs rs inr rupee
		rupees under below above over between within less more than max min upto tak se kam ke ki ka ko liye lie mujhe
		chahiye chaiye hai hain ek de do dikhao dikha wala wale wali waala waale waali mere mera meri apne apna koi kuch
		bhi aur ya men mens man women womens woman lady ladies gents boys girl girls kids mine number no item items product products
		piece pieces stuff thing things store shop most least
		hello hi hii hey heya hlo helo namaste sat sri akal ji bro sir madam ok okay okk yes yeah yep nope thanks thank thx
		welcome sorry listen listening hear hearing say said tell talk speak speaking understand testing mic bye`)
)

func toSet(words string) map[string]bool {
	out := map[string]bool{}
	for _, w := range strings.Fields(words) {
		out[w] = true
	}
	return out
}

// Words reads a search with plain rules: prices, sizes, colours, collections, offers, stock, sort and occasion, and
// keeps what is left as the words that name the piece.
func Words(text string, v Vocab) Ask {
	var a Ask
	s := " " + strings.ToLower(text) + " "
	s = strings.NewReplacer("rs.", "rs ", "₹", " ₹", ",000", "000").Replace(s)

	s = cut(rangeRe, s, func(m []string) bool {
		lo, hi := rupees(m[1], m[2]), rupees(m[3], m[4])
		if lo < minPriceAsk || hi < minPriceAsk {
			return false
		}
		a.MinRupees, a.MaxRupees = min(lo, hi), max(lo, hi)
		return true
	})
	s = cut(maxRe, s, func(m []string) bool {
		n := rupees(m[1], m[2])
		if m[1] == "" {
			n = rupees(m[3], m[4])
		}
		if n < minPriceAsk {
			return false
		}
		a.MaxRupees = n
		return true
	})
	s = cut(minRe, s, func(m []string) bool {
		if n := rupees(m[1], m[2]); n >= minPriceAsk {
			a.MinRupees = n
			return true
		}
		return false
	})
	if a.MinRupees == 0 && a.MaxRupees == 0 {
		s = cut(bareRe, s, func(m []string) bool {
			n := rupees(firstOf(m[1], m[3], m[5]), firstOf(m[2], m[4]))
			if m[5] != "" {
				n = rupees(m[5], "k")
			}
			if n < minPriceAsk {
				return false
			}
			a.MaxRupees = n
			return true
		})
	}
	s = cut(sizeRe, s, func(m []string) bool {
		size := strings.TrimSpace(strings.ToUpper(firstOf(m[1]+" "+m[2], m[3]+" "+m[4], m[5], m[6])))
		a.Sizes = appendNew(a.Sizes, size)
		return true
	})
	for _, p := range readyPhrases {
		if strings.Contains(s, " "+p+" ") {
			a.Ready = true
			s = strings.ReplaceAll(s, " "+p+" ", " ")
		}
	}
	// Colours of more than one word ("light brown") before single words.
	for _, c := range v.Colours {
		if lc := strings.ToLower(c); strings.Contains(lc, " ") && strings.Contains(s, " "+lc+" ") {
			a.Colours = appendNew(a.Colours, c)
			s = strings.ReplaceAll(s, " "+lc+" ", " ")
		}
	}

	for _, w := range tokens(s) {
		switch {
		case offerWords[w]:
			a.Offers = true
		case cheapWords[w]:
			a.Sort = SortPriceAsc
		case dearWords[w]:
			a.Sort = SortPriceDesc
		case occasions[w] != "":
			if a.Occasion == "" {
				a.Occasion = occasions[w]
			}
		case colourOf(w, v) != "":
			a.Colours = appendNew(a.Colours, colourOf(w, v))
		case colourNames[w] || colourNames[colourWords[w]]:
			a.Colours = appendNew(a.Colours, firstOf(colourWords[w], w))
		case len(collectionsOf(w, v)) > 0:
			for _, slug := range collectionsOf(w, v) {
				a.Collections = appendNew(a.Collections, slug)
			}
		case stopWords[w] || isNumber(w) || len([]rune(w)) < 2:
		default:
			if len(a.Words) < maxWords {
				a.Words = appendNew(a.Words, w)
			}
		}
	}
	a.Sizes = CanonSizes(a.Sizes, v.Sizes)
	a.Colours = capTo(a.Colours)
	a.Collections = capTo(a.Collections)
	return a
}

// Plain splits a short search into the stems of the words that may name a piece and the bare numbers beside them
// (a size, often). Small words and single letters go.
func Plain(text string) (words, numbers []string) {
	for _, w := range tokens(text) {
		switch {
		case isNumber(w):
			numbers = append(numbers, w)
		case stopWords[w] || len([]rune(w)) < 2:
		default:
			words = append(words, Stem(w))
		}
	}
	return words, numbers
}

// cut removes each match keep accepts from s.
func cut(re *regexp.Regexp, s string, keep func(m []string) bool) string {
	return re.ReplaceAllStringFunc(s, func(match string) string {
		if keep(re.FindStringSubmatch(match)) {
			return " "
		}
		return match
	})
}

// rupees reads "4,500", "4.5" with "k" or "thousand", and gives 0 for anything unreadable or out of range.
func rupees(num, unit string) int64 {
	f, err := strconv.ParseFloat(strings.ReplaceAll(num, ",", ""), 64)
	if err != nil || f <= 0 {
		return 0
	}
	if unit != "" {
		f *= 1000
	}
	if f > maxPrice {
		return 0
	}
	return int64(f)
}

func firstOf(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

// tokens splits on anything that is not a letter, digit or apostrophe.
func tokens(s string) []string {
	return strings.FieldsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '\'' })
}

func isNumber(w string) bool {
	_, err := strconv.ParseFloat(w, 64)
	return err == nil
}

// Stem drops a plural "s" so "boots" finds "Boot" (never from "ss", so "dress" stays whole).
func Stem(w string) string {
	w = strings.ToLower(w)
	switch {
	case len(w) > 4 && strings.HasSuffix(w, "ies"):
		return w[:len(w)-3] + "y"
	case len(w) > 3 && strings.HasSuffix(w, "s") && !strings.HasSuffix(w, "ss"):
		return w[:len(w)-1]
	}
	return w
}

// colourOf is the store's colour a word names, or "".
func colourOf(w string, v Vocab) string {
	for _, try := range []string{w, colourWords[w]} {
		if try == "" {
			continue
		}
		for _, c := range v.Colours {
			if strings.EqualFold(c, try) {
				return c
			}
		}
	}
	return ""
}

// collectionsOf are the collections a word names: by the last word of the name ("Cowboy Boots" by "boot") or the
// whole one word name, plural or not.
func collectionsOf(w string, v Vocab) []string {
	var out []string
	sw := Stem(w)
	for _, c := range v.Collections {
		name := strings.Fields(strings.ToLower(c.Name))
		if len(name) > 0 && Stem(name[len(name)-1]) == sw {
			out = append(out, c.Slug)
		}
	}
	return out
}

// CanonSizes gives each size asked the store's own spelling: "uk9" is "UK 9", and a bare "9" is every size the store
// sells numbered 9 ("UK 9"). A size the store does not sell is kept as asked, so the search can say so.
func CanonSizes(asked, sold []string) []string {
	var out []string
	for _, a := range asked {
		matched := false
		for _, s := range sold {
			if squash(s) == squash(a) || (isNumber(a) && sizeNumber(s) == a) {
				out = appendNew(out, s)
				matched = true
			}
		}
		if !matched {
			out = appendNew(out, a)
		}
	}
	return capTo(out)
}

func squash(s string) string { return strings.ToUpper(strings.Join(strings.Fields(s), "")) }

// sizeNumber is the number in a size like "UK 9", or "".
func sizeNumber(s string) string {
	f := strings.Fields(s)
	if len(f) == 0 {
		return ""
	}
	if n := f[len(f)-1]; isNumber(n) {
		return n
	}
	return ""
}

func appendNew(list []string, v string) []string {
	if v == "" {
		return list
	}
	for _, x := range list {
		if strings.EqualFold(x, v) {
			return list
		}
	}
	return append(list, v)
}

func capTo(list []string) []string {
	if len(list) > maxValues {
		return list[:maxValues]
	}
	return list
}
