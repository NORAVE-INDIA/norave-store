package pages

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/site"
)

const goodStory = `{"on":true,"date":"2027-01-12","excerpt":" How to measure. ","cover":{"id":"cover","type":"photo","hidden":false,"image":"/media/a.webp","alt":"A felt hat","focus":{"x":40,"y":60}}}`

func storyDoc(story string) string {
	return fmt.Sprintf(`{"list":[{"id":"p_1","slug":"hat-size","title":"Hat size","story":%s,"sections":[{"id":"s_1","type":"document","heading":"Hat size","body":"Words","updated":"2027-02-01"},{"id":"s_2","type":"document","body":"More","updated":"2027-01-20"}]}]}`, story)
}

func TestDecodeStory(t *testing.T) {
	got := Decode([]byte(storyDoc(goodStory)), media).List
	if len(got) != 1 || got[0].Story == nil {
		t.Fatalf("got %+v", got)
	}
	if want := (Story{Date: "2027-01-12", Excerpt: "How to measure.", Image: "/media/a.webp", Alt: "A felt hat", Focus: "40% 60%"}); *got[0].Story != want {
		t.Errorf("got %+v, want %+v", *got[0].Story, want)
	}
	// Anything that cannot show on the Journal leaves the page itself on the store.
	for name, story := range map[string]string{
		"off":              strings.Replace(goodStory, `"on":true`, `"on":false`, 1),
		"no date":          strings.Replace(goodStory, "2027-01-12", "", 1),
		"a day not real":   strings.Replace(goodStory, "2027-01-12", "2027-02-31", 1),
		"no cover":         strings.Replace(goodStory, "/media/a.webp", "", 1),
		"a cover from out": strings.Replace(goodStory, "/media/a.webp", "https://evil.example/a.webp", 1),
		"null":             "null", "a number": "5", "a broken cover": `{"on":true,"date":"2027-01-12","cover":5}`,
	} {
		got := Decode([]byte(storyDoc(story)), media).List
		if len(got) != 1 || got[0].Story != nil || len(got[0].Sections) != 2 {
			t.Errorf("%s: got %+v", name, got)
		}
	}
	long := Decode([]byte(storyDoc(strings.Replace(goodStory, " How to measure. ", strings.Repeat("é", maxExcerpt+1), 1))), media).List
	if long[0].Story == nil || long[0].Story.Excerpt != "" {
		t.Errorf("an excerpt over the limit is left out, not the story: %+v", long[0].Story)
	}
}

func TestListCarriesStoryAndLastChange(t *testing.T) {
	list := func(raw string) Summary {
		rec := get(router(&fakeSource{s: site.Site{Pages: json.RawMessage(raw)}}, nil), "/v1/pages")
		var out struct{ Pages []Summary }
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || len(out.Pages) != 1 {
			t.Fatalf("got %s (%v)", rec.Body, err)
		}
		return out.Pages[0]
	}
	if p := list(storyDoc(goodStory)); p.Story == nil || p.Changed != "2027-02-01" {
		t.Errorf("a story with a later document: %+v", p)
	}
	if p := list(storyDoc(strings.Replace(goodStory, "2027-01-12", "2027-03-01", 1))); p.Changed != "2027-03-01" {
		t.Errorf("a story newer than its document: %+v", p)
	}
	if p := list(`{"list":[{"id":"p_1","slug":"about","title":"About"}]}`); p.Story != nil || p.Changed != "" {
		t.Errorf("a plain page: %+v", p)
	}
}
