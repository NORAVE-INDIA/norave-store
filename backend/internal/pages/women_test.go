package pages

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/site"
)

const womenDoc = `{"home":{"sections":[{"id":"s_1","type":"hero","headline":"Ride"},{"id":"s_2","type":"door","heading":"For her too","button_label":"Shop women","image":"/media/d.webp","alt":"A door","focus":{"x":30,"y":40},"body":"left out"},{"id":"s_3","type":"door"}]},
"women":{"sections":[{"id":"w_1","type":"hero","headline":"A new light"},{"id":"w_2","type":"journal","heading":"The Journal","view_all":"Read every story"},{"id":"w_3","type":"journal","hidden":true}]}}`

func TestWomensFrontPageAndTheDoor(t *testing.T) {
	home := func(state, path string) []Section {
		t.Helper()
		rec := get(router(&fakeSource{s: site.Site{Women: site.Women{State: state}, Pages: json.RawMessage(womenDoc)}}, nil), path)
		var out Home
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != 200 {
			t.Fatalf("%s: %d %s", path, rec.Code, rec.Body)
		}
		return out.Sections
	}
	for _, state := range []string{"", site.WomenOff, site.WomenTeam} {
		if got := home(state, "/v1/home"); len(got) != 1 || got[0].Type != "hero" {
			t.Errorf("state %q: his page shows a door to a side that is not open: %+v", state, got)
		}
	}
	his := home(site.WomenEveryone, "/v1/home?for=men")
	if len(his) != 2 || his[1].Heading != "For her too" || his[1].ButtonLabel != "Shop women" || his[1].Focus != "30% 40%" || his[1].Body != "" {
		t.Errorf("his page with her side open: %+v", his)
	}
	hers := home(site.WomenTeam, "/v1/home?for=women")
	if len(hers) != 2 || hers[0].Headline != "A new light" || hers[1].ViewAll != "Read every story" {
		t.Errorf("her page: %+v", hers)
	}
	// Broken on one side loses only that side.
	d := Decode([]byte(`{"home":5,"women":{"sections":[{"id":"w_1","type":"band"}]}}`), media)
	if len(d.Women.Sections) != 1 || d.Home.Sections == nil {
		t.Errorf("a broken home took her page with it: %+v", d)
	}
	if d := Decode(nil, media); d.Women.Sections == nil {
		t.Error("no pages must still be a list")
	}
}

func TestStorySide(t *testing.T) {
	for side, want := range map[string]string{"women": "women", "men": "men", "": "", "both": "", "kids": ""} {
		got := Decode([]byte(storyDoc(strings.Replace(goodStory, `"on":true`, `"on":true,"side":"`+side+`"`, 1))), media).List
		if len(got) != 1 || got[0].Story == nil || got[0].Story.Side != want {
			t.Errorf("side %q: %+v", side, got[0].Story)
		}
	}
}
