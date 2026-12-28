package catalog

import (
	"context"
	"reflect"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/understand"
)

// Short searches (one or two words) forgive order, plurals, spelling and the other names people use.
func TestSearchForgivesTheWords(t *testing.T) {
	svc := NewService(shelfStore{}, "https://cdn.test")
	boots := []string{"chelsea-boot", "cowboy-boot", "rodeo-boot"}
	cases := []struct {
		name, q   string
		want      []string
		corrected string
		dropped   []string // nil: the search was matched by name, so no chips
	}{
		{"a name", "Leather Belt", []string{"leather-belt"}, "", nil},
		{"half a word while typing", "bel", []string{"leather-belt"}, "", nil},
		{"plural", "belts", []string{"leather-belt"}, "", nil},
		{"the other way round", "belt leather", []string{"leather-belt"}, "", nil},
		{"a colour it comes in", "black belt", []string{"leather-belt"}, "", nil},
		{"a colour alone", "tan", []string{"rodeo-boot"}, "", nil},
		{"small words do not count", "the boots", boots, "", nil},
		{"a size it comes in", "belt 34", []string{"leather-belt"}, "", nil},
		{"a size nobody sells is not in the way", "belt 99", []string{"leather-belt"}, "", nil},
		{"a word only its story uses", "brass", []string{"leather-belt"}, "", nil},
		{"a wrong letter", "belr", []string{"leather-belt"}, "belt", nil},
		{"letters swapped", "blet", []string{"leather-belt"}, "belt", nil},
		{"a letter missing", "blak belt", []string{"leather-belt"}, "black belt", nil},
		{"a letter too many", "cowboyy", []string{"cowboy-boot"}, "cowboy", nil},
		{"a longer word, two mistakes", "chalsia", []string{"chelsea-boot"}, "chelsea", nil},
		{"two words for one", "cow boy", []string{"cowboy-boot"}, "cowboy", nil},
		{"one word for two", "felthats", []string{"felt-hat"}, "felt hats", nil},
		{"the other name", "topi", []string{"felt-hat"}, "hat", nil},
		{"the other name and a colour", "black shoes", []string{"chelsea-boot"}, "black boots", nil},
		{"none in that colour, so every colour", "maroon belt", []string{"leather-belt"}, "", []string{"colours"}},
		{"on offer", "boots sale", []string{"chelsea-boot"}, "", []string{}},
		{"only a wish", "deals", []string{"chelsea-boot"}, "", []string{}},
		{"an extra word", "comfy boots", boots, "", []string{"words"}},
		{"the occasion ranks", "wedding boots", boots, "", []string{}},
		{"a piece the store does not sell", "purse", []string{}, "", nil},
		{"not sold, never guessed into something else", "bolo", []string{}, "", nil},
		{"nothing like it", "zzzz-nothing", []string{}, "", nil},
		{"signs are not wildcards", "%%", []string{}, "", nil},
		{"only small words", "for you", []string{}, "", nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res, err := svc.Search(context.Background(), c.q, SideAll, 8, false, false)
			if err != nil {
				t.Fatal(err)
			}
			if got := cardSlugs(res.Products); !reflect.DeepEqual(got, c.want) || res.Total != len(c.want) {
				t.Fatalf("%q found %v (total %d), want %v", c.q, got, res.Total, c.want)
			}
			if res.Corrected != c.corrected || res.Query != c.q {
				t.Fatalf("%q corrected to %q, want %q (query %q)", c.q, res.Corrected, c.corrected, res.Query)
			}
			switch {
			case c.dropped == nil && res.Understood != nil:
				t.Fatalf("%q shows chips: %+v", c.q, res.Understood)
			case c.dropped != nil && (res.Understood == nil || !reflect.DeepEqual(res.Understood.Dropped, c.dropped)):
				t.Fatalf("%q understood %+v, want dropped %v", c.q, res.Understood, c.dropped)
			}
		})
	}
}

// A name that starts with the words comes before one that only comes in that colour or collection.
func TestSearchRanksTheNameFirst(t *testing.T) {
	svc := NewService(shelfStore{}, "https://cdn.test")
	res, err := svc.Search(context.Background(), "cowboy boot", SideAll, 8, false, false)
	if err != nil {
		t.Fatal(err)
	}
	if got := cardSlugs(res.Products); len(got) != 1 || got[0] != "cowboy-boot" {
		t.Fatalf("found %v", got)
	}
	res, _ = svc.Search(context.Background(), "boots", SideAll, 1, false, false)
	if len(res.Products) != 1 || res.Total != 3 || len(res.Collections) != 1 || res.Collections[0].Slug != "boots" {
		t.Fatalf("limit: %v of %d, collections %v", cardSlugs(res.Products), res.Total, res.Collections)
	}
}

// A piece that is a belt comes before one whose name only holds the word.
func TestSearchPutsTheKindFirst(t *testing.T) {
	d := &findData{own: map[string][]string{"a": {"belt", "gift", "set"}, "b": {"classic", "belt"}}}
	for id, name := range map[string]string{"a": "Belt Gift Set", "b": "Classic Belt"} {
		d.items = append(d.items, item{id: id, card: Card{Name: name}, facts: []variantFact{{}}})
	}
	for _, q := range []string{"belt", "belts"} {
		if kept, _ := d.short(q); len(kept) != 2 || kept[0].id != "b" {
			t.Errorf("%q: %+v", q, kept)
		}
	}
	d.words = d.own
	if kept := d.match(understand.Ask{Words: []string{"belt"}}); len(kept) != 2 || kept[0].id != "b" {
		t.Errorf("long: %+v", kept)
	}
}

// A long search is spelled right before it is read, and the log keeps what the shopper wrote.
func TestFindSpellsLongSearches(t *testing.T) {
	log := make(fakeLog, 1)
	svc := NewService(shelfStore{}, "https://cdn.test").WithSearchLog(log)
	res, err := svc.Find(context.Background(), "a blak chelsee boot please", SideAll, 8, false, true, nil)
	if err != nil {
		t.Fatal(err)
	}
	if got := cardSlugs(res.Products); !reflect.DeepEqual(got, []string{"chelsea-boot"}) {
		t.Fatalf("found %v, understood %+v", got, res.Understood)
	}
	if got := <-log; got.Words != "a blak chelsee boot please" {
		t.Fatalf("the log holds %q", got.Words)
	}
}

// Every sent search is written down, the short ones too: read by the store's own rules, with no reason to give.
func TestSearchWritesDownSentSearches(t *testing.T) {
	log := make(fakeLog, 2)
	svc := NewService(shelfStore{}, "https://cdn.test").WithSearchLog(log)
	for _, sent := range []bool{false, true} { // typed, then sent
		if _, err := svc.Search(context.Background(), "blet", SideAll, 8, false, sent); err != nil {
			t.Fatal(err)
		}
	}
	got := <-log
	if got.Words != "blet" || got.ReadBy != understand.ByWords || got.FellBack != "" || got.GroqCalled || got.Results != 1 {
		t.Fatalf("written %+v", got)
	}
	if len(log) != 0 {
		t.Fatal("a typed search was written down")
	}
}

// namedStore is the shelf with the team's own list of other names.
type namedStore struct{ shelfStore }

func (namedStore) GetSearchNames(context.Context) (string, error) { return "belt: kamarbandh", nil }

func TestSearchUsesTheTeamsNames(t *testing.T) {
	svc := NewService(namedStore{}, "https://cdn.test")
	for q, want := range map[string][]string{"kamarbandh": {"leather-belt"}, "topi": {}} { // their list replaces the built-in one
		res, err := svc.Search(context.Background(), q, SideAll, 8, false, false)
		if err != nil || !reflect.DeepEqual(cardSlugs(res.Products), want) {
			t.Errorf("%q: %v %v, want %v", q, cardSlugs(res.Products), err, want)
		}
	}
}
