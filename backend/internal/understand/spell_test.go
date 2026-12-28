package understand

import (
	"maps"
	"testing"
)

// The words are mended only toward what the store sells, and what it knows is left alone.
func TestMend(t *testing.T) {
	own := []string{"cowboy", "boot", "boots", "leather", "belt", "belts", "chelsea", "black", "brown", "blackberry", "phone", "hat"}
	s := NewSpeller(own, map[string]bool{"boot": true, "belt": true, "hat": true, "phone": true}, []string{"brass", "buckle"}, Names(DefaultNames))
	for in, want := range map[string]string{
		"Blak Belt":                "black belt",
		"lether  belt, 34":         "leather  belt, 34",
		"cow boy boots":            "cowboy boots",
		"black berry":              "blackberry",
		"cowboyboots":              "cowboy boots",
		"caps":                     "hats",
		"smart phone":              "phone",
		"mobile":                   "phone",
		"hatt":                     "hat",
		"boat":                     "boot",
		"black belt":               "",
		"chel":                     "", // half typed
		"brass buckle":             "",
		"purse":                    "", // not sold
		"wallet":                   "",
		"wide back":                "", // everyday words, not wine or black
		"uk9 5k":                   "",
		"coat":                     "", // four letters: another first letter is another word
		"kaale shaadi sale":        "",
		"":                         "",
		"\u0a1f\u0a4b\u0a2a\u0a40": "",
	} {
		if got := s.Mend(in); got != want {
			t.Errorf("%q: %q, want %q", in, got, want)
		}
	}
}

// The team's own list, with the slips a person makes in it.
func TestNames(t *testing.T) {
	got := Names(" Hats : Topi, caps ,; wallet: purse; nothing here; :x; belt:")
	want := map[string]string{"topi": "hat", "cap": "hat", "purse": "wallet"}
	if !maps.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestDistance(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want int
	}{{"belt", "belt", 0}, {"blet", "belt", 1}, {"bel", "belt", 1}, {"beelt", "belt", 1}, {"bolt", "belt", 1}, {"chalsia", "chelsea", 2}, {"topi", "hat", 4}, {"éa", "ea", 1}} {
		if got := distance(c.a, c.b); got != c.want {
			t.Errorf("%s to %s: %d, want %d", c.a, c.b, got, c.want)
		}
	}
}
