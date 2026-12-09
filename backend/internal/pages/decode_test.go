package pages

import (
	"encoding/json"
	"strings"
	"testing"
)

const media = "https://media.example.com"

func TestDecodeTolerance(t *testing.T) {
	cases := []struct {
		name      string
		raw       string
		homeTypes []string
		slugs     []string
	}{
		{"empty input", ``, []string{}, []string{}},
		{"null", `null`, []string{}, []string{}},
		{"not json", `{oops`, []string{}, []string{}},
		{"wrong shape", `{"home":5,"list":"x"}`, []string{}, []string{}},
		{"unknown type dropped alone", `{"home":{"sections":[{"id":"s_1","type":"video"},{"id":"s_2","type":"band"}]}}`, []string{"band"}, []string{}},
		{"hero without headline dropped", `{"home":{"sections":[{"id":"s_1","type":"hero"},{"id":"s_2","type":"hero","headline":"Ride"}]}}`, []string{"hero"}, []string{}},
		{"hidden section filtered", `{"home":{"sections":[{"id":"s_1","type":"band","hidden":true},{"id":"s_2","type":"trending"}]}}`, []string{"trending"}, []string{}},
		{"text needs body", `{"home":{"sections":[{"id":"s_1","type":"text","heading":"Hi"},{"id":"s_2","type":"text","body":"Hi"}]}}`, []string{"text"}, []string{}},
		{"lookbook kept with its heading", `{"home":{"sections":[{"id":"s_1","type":"lookbook","heading":"The Lookbook","body":"dropped"}]}}`, []string{"lookbook"}, []string{}},
		{"featured needs a good slug", `{"home":{"sections":[{"id":"s_1","type":"featured","product_slug":"Bad Slug"},{"id":"s_2","type":"featured","product_slug":"boot-1"}]}}`, []string{"featured"}, []string{}},
		{"hidden page filtered", `{"list":[{"id":"p_1","slug":"story","title":"Story","hidden":true},{"id":"p_2","slug":"care","title":"Care"}]}`, []string{}, []string{"care"}},
		{"bad slug page dropped", `{"list":[{"id":"p_1","slug":"Bad Slug","title":"x"},{"id":"p_2","slug":"care","title":"Care"}]}`, []string{}, []string{"care"}},
		{"duplicate slug first wins", `{"list":[{"id":"p_1","slug":"care","title":"A"},{"id":"p_2","slug":"care","title":"B"}]}`, []string{}, []string{"care"}},
		{"page without title dropped", `{"list":[{"id":"p_1","slug":"care"}]}`, []string{}, []string{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			d := Decode([]byte(c.raw), media)
			got := []string{}
			for _, s := range d.Home.Sections {
				got = append(got, s.Type)
			}
			if !equal(got, c.homeTypes) {
				t.Errorf("home types = %v, want %v", got, c.homeTypes)
			}
			slugs := []string{}
			for _, p := range d.List {
				slugs = append(slugs, p.Slug)
			}
			if !equal(slugs, c.slugs) {
				t.Errorf("slugs = %v, want %v", slugs, c.slugs)
			}
			if d.Home.Sections == nil || d.List == nil {
				t.Error("lists must never be nil")
			}
		})
	}
}

func equal(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestPhotoImageRule(t *testing.T) {
	cases := []struct {
		image string
		keep  bool
	}{
		{"https://media.example.com/a/b.webp", true},
		{"/media/a/b.webp", true},
		{"http://media.example.com/a.webp", false},
		{"https://evil.example.org/a.webp", false},
		{"https://media.example.com.evil.org/a.webp", false},
		{"https://media.example.com@evil.org/a.webp", false},
		{"//media.example.com/a.webp", false},
		{"/media/../etc", false},
		{"/\\evil.com", false},
		{"javascript:alert(1)", false},
		{"data:image/png;base64,AAAA", false},
		{"", false},
	}
	for _, c := range cases {
		t.Run(c.image, func(t *testing.T) {
			raw, _ := json.Marshal(map[string]any{"home": map[string]any{"sections": []any{
				map[string]any{"id": "s_1", "type": "photo", "image": c.image, "alt": "A hat"},
			}}})
			d := Decode(raw, media)
			if got := len(d.Home.Sections) == 1; got != c.keep {
				t.Fatalf("kept = %v, want %v", got, c.keep)
			}
		})
	}
}

func TestPhotoNeedsMediaHostWhenNoneConfigured(t *testing.T) {
	raw := `{"home":{"sections":[{"id":"s_1","type":"photo","image":"https://media.example.com/a.webp","alt":"x"},{"id":"s_2","type":"photo","image":"/media/a.webp","alt":"x"}]}}`
	d := Decode([]byte(raw), "")
	if len(d.Home.Sections) != 1 || d.Home.Sections[0].ID != "s_2" {
		t.Fatalf("only the /media/ path may stay: %+v", d.Home.Sections)
	}
}

func TestCTAHrefRule(t *testing.T) {
	cases := []struct {
		href string
		keep bool
	}{
		{"/products", true},
		{"/pages/our-story", true},
		{"https://www.amazon.in/dp/X", true},
		{"mailto:care@norave.example", true},
		{"//evil.com", false},
		{"/\\evil.com", false},
		{"\\\\evil.com", false},
		{"/\t/evil.com", false},
		{"/\n/evil.com", false},
		{"/\r/evil.com", false},
		{"/pro\x00ducts", false},
		{"javascript:alert(1)", false},
		{"data:text/html,x", false},
		{"http://example.com", false},
		{"https://", false},
		{"", false},
	}
	for _, c := range cases {
		t.Run(c.href, func(t *testing.T) {
			raw, _ := json.Marshal(map[string]any{"home": map[string]any{"sections": []any{
				map[string]any{"id": "s_1", "type": "hero", "headline": "Ride", "cta": map[string]any{"label": "Shop", "href": c.href}},
			}}})
			d := Decode(raw, media)
			if len(d.Home.Sections) != 1 {
				t.Fatalf("section must stay, got %d", len(d.Home.Sections))
			}
			if got := d.Home.Sections[0].CTA != nil; got != c.keep {
				t.Fatalf("cta kept = %v, want %v", got, c.keep)
			}
		})
	}
}

func TestDecodeKeepsFieldsAndOrder(t *testing.T) {
	raw := `{"home":{"sections":[
{"id":"s_1","type":"hero","eyebrow":"New","headline":"Ride","body":"Hats","hat":true,"cta":{"label":"Shop","href":"/products"},"extra":1},
{"id":"s_2","type":"products","heading":"All"},
{"id":"s_3","type":"photo","image":"/media/a.webp","alt":"A hat","focus":{"x":50,"y":60},"caption":"Fall"}]},
"list":[{"id":"p_1","slug":"our-story","title":"Our story","seo":{"title":"T","description":"D"},"sections":[{"id":"s_4","type":"text","body":"Words","align":"center"}]}]}`
	d := Decode([]byte(raw), media)
	if len(d.Home.Sections) != 3 || d.Home.Sections[0].Eyebrow != "New" || !d.Home.Sections[0].Hat ||
		d.Home.Sections[1].Heading != "All" || d.Home.Sections[2].Focus != "50% 60%" || d.Home.Sections[2].Caption != "Fall" {
		t.Fatalf("home wrong: %+v", d.Home.Sections)
	}
	p := d.List[0]
	if p.Title != "Our story" || p.SEO.Description != "D" || len(p.Sections) != 1 || p.Sections[0].Align != "center" {
		t.Fatalf("page wrong: %+v", p)
	}
}

// TestDecodeMissionControlShapes pins the exact field shapes Mission Control publishes (backend internal/site
// pages_types.go): hat is true or false, focus is {x, y} in percent.
func TestDecodeMissionControlShapes(t *testing.T) {
	raw := []byte(`{"home":{"sections":[
{"id":"s_1","type":"hero","headline":"Boots","hat":true},
{"id":"s_2","type":"photo","asset_id":"a1","image":"/media/a.webp","alt":"A hat","focus":{"x":20,"y":80}},
{"id":"s_3","type":"photo","image":"/media/b.webp","alt":"B"},
{"id":"s_4","type":"photo","image":"/media/c.webp","alt":"C","focus":{"x":140,"y":-3}}]},"list":[]}`)
	d := Decode(raw, "")
	if len(d.Home.Sections) != 4 {
		t.Fatalf("kept %d sections, want 4: %+v", len(d.Home.Sections), d.Home.Sections)
	}
	if !d.Home.Sections[0].Hat {
		t.Error("hero hat should be on")
	}
	for i, want := range []string{"", "20% 80%", "50% 50%", "50% 50%"} {
		if got := d.Home.Sections[i].Focus; got != want {
			t.Errorf("section %d focus = %q, want %q", i, got, want)
		}
	}
}

func TestMediaImageFollowsTheMediaHostScheme(t *testing.T) {
	cases := []struct {
		img, base string
		want      bool
	}{
		{"https://media.example/a.webp", "https://media.example", true},
		{"http://media.example/a.webp", "https://media.example", false},
		{"http://localhost:9000/a.webp", "http://localhost:9000", true},
		{"https://localhost:9000/a.webp", "http://localhost:9000", false},
		{"http://evil.example/a.webp", "http://localhost:9000", false},
		{"https://media.example/a.webp", "ftp://media.example", false},
	}
	for _, c := range cases {
		if got := mediaImage(c.img, c.base); got != c.want {
			t.Errorf("mediaImage(%q, %q) = %v, want %v", c.img, c.base, got, c.want)
		}
	}
}

func TestDocumentSection(t *testing.T) {
	raw := `{"home":{"sections":[]},"list":[{"id":"p_1","slug":"privacy","title":"Privacy","seo":{"title":"T","description":"D"},"sections":[
{"id":"s_1","type":"document","heading":"Privacy","updated":"2026-11-16","body":"## What we keep\nWords","eyebrow":"dropped","align":"center"},
{"id":"s_2","type":"document","heading":"Terms","updated":"16 Nov 2026","body":"Words"},
{"id":"s_3","type":"document","heading":"Empty","body":"  "}]}]}`
	d := Decode([]byte(raw), "https://media.example.com")
	if len(d.List) != 1 {
		t.Fatalf("one page: %+v", d.List)
	}
	ss := d.List[0].Sections
	if len(ss) != 2 {
		t.Fatalf("a document with no body is left out: %+v", ss)
	}
	if s := ss[0]; s.Type != "document" || s.Heading != "Privacy" || s.Updated != "2026-11-16" || s.Body != "## What we keep\nWords" || s.Eyebrow != "" || s.Align != "" {
		t.Errorf("document keeps heading, day and body only: %+v", s)
	}
	if s := ss[1]; s.Updated != "" || s.Body != "Words" {
		t.Errorf("a day that is not YYYY-MM-DD is dropped, the section stays: %+v", s)
	}
	for _, bad := range []string{"2026-13-01", "2026-11-32", "2026-02-31", "2026-1-5", ""} {
		if validDay(bad) {
			t.Errorf("%q should not pass as a day", bad)
		}
	}
}

func TestDecodePerson(t *testing.T) {
	raw := []byte(`{"home":{"sections":[]},"list":[{"id":"p_1","slug":"about","title":"About","sections":[
{"id":"s_1","type":"person","heading":"Simran Dhindsa","eyebrow":"Partner","body":"A few **words**.","asset_id":"a1","image":"https://media.example.com/m/1.webp","alt":"Simran","focus":{"x":40,"y":20},"caption":"dropped"},
{"id":"s_2","type":"person","heading":"Harman Dhindsa","image":"https://elsewhere.example/x.webp","alt":"x"},
{"id":"s_3","type":"person","heading":"   ","eyebrow":"Partner"}]}]}`)
	ss := Decode(raw, "https://media.example.com").List[0].Sections
	if len(ss) != 2 {
		t.Fatalf("kept %d people, want 2 (a person with no name is left out): %+v", len(ss), ss)
	}
	if s := ss[0]; s.Heading != "Simran Dhindsa" || s.Eyebrow != "Partner" || s.Body != "A few **words**." || s.Image == "" || s.Alt != "Simran" || s.Focus != "40% 20%" || s.Caption != "" {
		t.Errorf("first person %+v", s)
	}
	// A portrait from another host is dropped, the person stays and the store shows the initials.
	if s := ss[1]; s.Heading != "Harman Dhindsa" || s.Image != "" || s.Alt != "" {
		t.Errorf("second person %+v", s)
	}
}

// TestDecodeProductsChoices pins the products section's choices made in Mission Control: the layout (dropped
// before 26 Nov 2026, so a list never reached the store), how many pieces, and the words of the shop link.
func TestDecodeProductsChoices(t *testing.T) {
	raw := []byte(`{"home":{"sections":[
{"id":"s_1","type":"products","heading":"Shop","layout":"list","count":12,"view_all":"Every piece"},
{"id":"s_2","type":"products","layout":"carousel","count":99},
{"id":"s_3","type":"products","count":-2},
{"id":"s_4","type":"lookbook","layout":"list","count":4,"view_all":"x"}]}}`)
	s := Decode(raw, media).Home.Sections
	if len(s) != 4 {
		t.Fatalf("sections: %+v", s)
	}
	if s[0].Layout != "list" || s[0].Count != 12 || s[0].ViewAll != "Every piece" {
		t.Errorf("choices lost: %+v", s[0])
	}
	// A layout or count the store does not know falls back to the store's own (grid, and 8 pieces).
	if s[1].Layout != "" || s[1].Count != 0 || s[2].Count != 0 {
		t.Errorf("bad choices kept: %+v %+v", s[1], s[2])
	}
	if s[3].Layout != "" || s[3].Count != 0 || s[3].ViewAll != "" {
		t.Errorf("a lookbook keeps no products choices: %+v", s[3])
	}
}

// TestDecodeTiles keeps the category tiles section and its heading, and nothing else of it.
func TestDecodeTiles(t *testing.T) {
	raw := []byte(`{"home":{"sections":[{"id":"s_1","type":"tiles","heading":"Shop by category","body":"x","count":4,"view_all":"Every piece"}]}}`)
	s := Decode(raw, media).Home.Sections
	if len(s) != 1 || s[0].Type != "tiles" || s[0].Heading != "Shop by category" || s[0].Body != "" || s[0].Count != 0 || s[0].ViewAll != "Every piece" {
		t.Fatalf("tiles: %+v", s)
	}
}

// TestDecodeSignupAndFeaturedButton keeps the signup words and the featured button's words, and drops words too long.
func TestDecodeSignupAndFeaturedButton(t *testing.T) {
	raw := []byte(`{"home":{"sections":[` +
		`{"id":"s_1","type":"signup","heading":"Hear first","body":"Only when a batch opens.","button_label":"Tell me","count":4},` +
		`{"id":"s_2","type":"featured","product_slug":"belt","button_label":"See the belt"},` +
		`{"id":"s_3","type":"featured","product_slug":"hat","button_label":"` + strings.Repeat("a", maxViewAll+1) + `"}]}}`)
	s := Decode(raw, "").Home.Sections
	if len(s) != 3 || s[0].Heading != "Hear first" || s[0].Body != "Only when a batch opens." || s[0].ButtonLabel != "Tell me" || s[0].Count != 0 {
		t.Fatalf("signup: %+v", s)
	}
	if s[1].ButtonLabel != "See the belt" || s[2].ButtonLabel != "" || s[2].ProductSlug != "hat" {
		t.Errorf("featured: %+v %+v", s[1], s[2])
	}
}

// Step 15g: a signup's offers box and its words pass through; words too long fall back to the store's, words for a
// box that is off are dropped, and no other section takes them.
func TestDecodeSignupOffers(t *testing.T) {
	page := func(sec string) Section {
		s := Decode([]byte(`{"home":{"sections":[`+sec+`]}}`), "").Home.Sections
		if len(s) != 1 {
			t.Fatalf("sections %+v", s)
		}
		return s[0]
	}
	if s := page(`{"id":"s_1","type":"signup","offers":true,"offers_label":" Also offers "}`); !s.Offers || s.OffersLabel != "Also offers" {
		t.Errorf("on: %+v", s)
	}
	if s := page(`{"id":"s_1","type":"signup","offers":true,"offers_label":"` + strings.Repeat("a", maxOffersBox+1) + `"}`); !s.Offers || s.OffersLabel != "" {
		t.Errorf("too long: %+v", s)
	}
	if s := page(`{"id":"s_1","type":"signup","offers_label":"Also offers"}`); s.Offers || s.OffersLabel != "" {
		t.Errorf("off: %+v", s)
	}
	if s := page(`{"id":"s_1","type":"text","body":"Hi","offers":true,"offers_label":"x"}`); s.Offers || s.OffersLabel != "" {
		t.Errorf("text section: %+v", s)
	}
}
