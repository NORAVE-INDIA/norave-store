package understand

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// DefaultNames are what shoppers call a piece when the store calls it something else, used until Mission Control's own
// list is written (New store words, Other names for a piece; its default is this same text). A name counts only while
// the store sells the piece.
const DefaultNames = "boot: shoes, footwear, joota, joote, jutti; hat: topi, cap, fedora; belt: patta, peti, waistband; wallet: purse, batua, billfold, cardholder; phone: mobile, smartphone, handset"

// Names reads that list into the piece each name points to, both by their stem. A part it cannot read is left out.
func Names(text string) map[string]string {
	out := map[string]string{}
	for part := range strings.SplitSeq(strings.ToLower(text), ";") {
		piece, names, _ := strings.Cut(part, ":")
		piece = strings.TrimSpace(piece)
		for name := range strings.SplitSeq(names, ",") {
			if name = strings.TrimSpace(name); name != "" && piece != "" {
				out[Stem(name)] = Stem(piece)
			}
		}
	}
	return out
}

// plainWords are everyday words one letter away from a colour or a piece, never taken for a slip.
var plainWords = toSet("back blank wide long soft hard hand full small large big real pure last late best rest")

// Speller mends a search's words against what the store sells: the other names people use, two words written for one,
// one for two, then slips of a letter or two. A word the store knows is never changed, and a piece it does not sell is
// never turned into something else. Build it with NewSpeller.
type Speller struct {
	own   map[string]bool   // stems of the pieces' own words: names, collections, colours
	list  []string          // the same words as written, sorted, so equal guesses always choose the same one
	kinds map[string]bool   // stems of the kinds of piece ("hat")
	said  []string          // words of the descriptions: known, never guessed
	names map[string]string // what shoppers call a piece → the store's word for it, by stems
}

// NewSpeller takes the pieces' own words, the stems of their kinds, the words of their descriptions, all lowercase,
// and the other names shoppers use (Names).
func NewSpeller(own []string, kinds map[string]bool, described []string, names map[string]string) *Speller {
	s := &Speller{own: map[string]bool{}, kinds: kinds, said: described, names: names}
	for _, w := range own {
		if !isNumber(w) {
			s.own[Stem(w)] = true
			s.list = append(s.list, w)
		}
	}
	slices.Sort(s.list)
	s.list = slices.Compact(s.list)
	return s
}

// A word is letters (with their marks), digits and apostrophes.
var wordRe = regexp.MustCompile(`[\p{L}\p{M}\p{N}']+`)

// Mend returns the text with its words put right, lowercase, or "" when there is nothing to change.
func (s *Speller) Mend(text string) string {
	text = strings.ToLower(text)
	at := wordRe.FindAllStringIndex(text, -1)
	var out strings.Builder
	done, changed := 0, false
	for i := 0; i < len(at); i++ {
		start, end := at[i][0], at[i][1]
		word := text[start:end]
		var fixed string
		if i+1 < len(at) && text[end:at[i+1][0]] == " " && s.sold(word+text[at[i+1][0]:at[i+1][1]]) {
			i++ // "cow boy" and "card holder" are one word here
			end = at[i][1]
			fixed = s.word(word + text[at[i][0]:end])
		} else {
			fixed = s.word(word)
		}
		changed = changed || fixed != text[start:end]
		out.WriteString(text[done:start] + fixed)
		done = end
	}
	if !changed {
		return ""
	}
	return out.String() + text[done:]
}

// sold: a word of the pieces, or another name for one.
func (s *Speller) sold(w string) bool { return s.own[Stem(w)] || s.own[s.names[Stem(w)]] }

// word is one word put right, or the word itself.
func (s *Speller) word(w string) string {
	stem := Stem(w)
	if s.own[stem] || strings.ContainsFunc(w, unicode.IsDigit) {
		return w
	}
	if other := s.names[stem]; other != "" {
		switch {
		case !s.own[other]:
			return w // a piece the store does not sell
		case w != stem:
			return other + "s"
		}
		return other
	}
	if s.knows(w, stem) {
		return w
	}
	for i := 3; i <= len(w)-3; i++ {
		if s.own[w[:i]] && s.own[Stem(w[i:])] {
			return w[:i] + " " + w[i:]
		}
	}
	return s.nearest(w)
}

// knows: a word of the pieces, half typed or whole, or one the rules read (a colour, an occasion, a sale, small talk).
func (s *Speller) knows(w, stem string) bool {
	starts := func(x string) bool { return strings.HasPrefix(x, stem) }
	return slices.ContainsFunc(s.list, starts) || slices.ContainsFunc(s.said, starts) || plainWords[w] || stopWords[w] ||
		offerWords[w] || cheapWords[w] || dearWords[w] || occasions[w] != "" || colourNames[w] || colourWords[w] != "" ||
		slices.ContainsFunc(readyPhrases, func(p string) bool { return slices.Contains(strings.Fields(p), w) })
}

// nearest is the closest of the pieces' own words, or w when none is close enough: one slip in a word of four to six
// letters (four only with the same first letter), two in a longer one.
func (s *Speller) nearest(w string) string {
	n := len([]rune(w))
	if n < 4 {
		return w
	}
	best, most := w, 1
	if n >= 7 {
		most = 2
	}
	rank := 1 << 30
	for _, own := range s.list {
		short := len([]rune(own)) < 4
		first := own[0] == w[0]
		if (short && !s.kinds[own]) || ((n == 4 || short) && !first) {
			continue
		}
		d := distance(w, own)
		if d > most {
			continue
		}
		r := d * 4 // fewer slips, then the same first letter, then a kind of piece, then the alphabet
		if !first {
			r += 2
		}
		if !s.kinds[Stem(own)] {
			r++
		}
		if r < rank {
			best, rank = own, r
		}
	}
	return best
}

// distance counts the slips between two words: a letter added, missing or wrong, or two neighbours swapped.
func distance(a, b string) int {
	x, y := []rune(a), []rune(b)
	before, last, row := make([]int, len(y)+1), make([]int, len(y)+1), make([]int, len(y)+1)
	for j := range last {
		last[j] = j
	}
	for i := 1; i <= len(x); i++ {
		row[0] = i
		for j := 1; j <= len(y); j++ {
			cost := 1
			if x[i-1] == y[j-1] {
				cost = 0
			}
			row[j] = min(last[j]+1, row[j-1]+1, last[j-1]+cost)
			if i > 1 && j > 1 && x[i-1] == y[j-2] && x[i-2] == y[j-1] {
				row[j] = min(row[j], before[j-2]+1)
			}
		}
		before, last, row = last, row, before
	}
	return last[len(y)]
}
