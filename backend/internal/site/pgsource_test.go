package site

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

type fakeReader struct {
	payload string
	err     error
	calls   int
}

func (f *fakeReader) GetPublishedSite(context.Context) (dbq.ContentPublicSiteV1, error) {
	f.calls++
	if f.err != nil {
		return dbq.ContentPublicSiteV1{}, f.err
	}
	v := int32(3)
	return dbq.ContentPublicSiteV1{Version: &v, Payload: []byte(f.payload)}, nil
}

const fullPayload = `{"brand":{"name":"NORAVE","tagline":"Western wear"},"announcement":{"text":"Free shipping"},
"nav":[{"label":"Hats","href":"/hats"}],"footer":{"columns":[{"title":"Help","links":[{"label":"Returns","href":"/returns"}]}],
"social":[{"network":"instagram","label":"Instagram","href":"https://instagram.com/norave"}],"note":"Made with care"},
"home":{"eyebrow":"New","headline":"Ride in style","body":"Hats and belts.","cta":{"label":"Shop","href":"/products"},
"hero":{"image":"https://media.example/h.webp","alt":"A hat","focus":"50% 60%"}},
"seo":{"title":"NORAVE","title_template":"%s | NORAVE","description":"Western wear"},"later_key":{"x":1}}`

func TestDecode(t *testing.T) {
	cases := []struct {
		name    string
		payload string
		check   func(t *testing.T, s Site)
		wantErr bool
	}{
		{"full payload, unknown key ignored", fullPayload, func(t *testing.T, s Site) {
			if s.Home.Hero == nil || s.Home.Hero.Focus != "50% 60%" || s.Home.CTA.Href != "/products" || s.Announcement.Text != "Free shipping" ||
				s.Footer.Columns[0].Links[0].Label != "Returns" || s.SEO.TitleTemplate != "%s | NORAVE" || s.Preview {
				t.Fatalf("decoded wrong: %+v", s)
			}
		}, false},
		{"switched off footer links are left out, and a column with none left", `{"brand":{"name":"NORAVE"},"footer":{"columns":[
{"title":"Shop","links":[{"label":"Home","href":"/"},{"label":"Cowboy hats","href":"/collections/cowboy-hats","hidden":true}]},
{"title":"Legal","links":[{"label":"Privacy","href":"/privacy","hidden":true}]}],"social":[],"note":""}}`,
			func(t *testing.T, s Site) {
				c := s.Footer.Columns
				if len(c) != 1 || c[0].Title != "Shop" || len(c[0].Links) != 1 || c[0].Links[0].Label != "Home" {
					t.Fatalf("hidden links shown: %+v", c)
				}
			}, false},
		{"switched off menu links are left out", `{"brand":{"name":"NORAVE"},"nav":[{"label":"Home","href":"/"},{"label":"Hats","href":"/collections/hats","hidden":true}]}`,
			func(t *testing.T, s Site) {
				if len(s.Nav) != 1 || s.Nav[0].Label != "Home" {
					t.Fatalf("menu: %+v", s.Nav)
				}
				b, _ := json.Marshal(s.Nav)
				if strings.Contains(string(b), "hidden") {
					t.Fatalf("hidden sent to shoppers: %s", b)
				}
			}, false},
		{"a switched off announcement is left out, and so is one with no words", `{"brand":{"name":"NORAVE"},"announcement":{"text":"New season","href":"/","hidden":true}}`,
			func(t *testing.T, s Site) {
				if s.Announcement != nil {
					t.Fatalf("hidden bar shown: %+v", s.Announcement)
				}
				if s2, _ := Decode([]byte(`{"brand":{"name":"NORAVE"},"announcement":{"text":"  "}}`)); s2.Announcement != nil {
					t.Fatalf("empty bar shown: %+v", s2.Announcement)
				}
				b, _ := json.Marshal(Site{Announcement: &Announcement{Text: "Hi"}})
				if strings.Contains(string(b), "hidden") {
					t.Fatalf("hidden sent to shoppers: %s", b)
				}
			}, false},
		{"starter: null announcement, no hero, empty lists", `{"brand":{"name":"NORAVE","tagline":""},"announcement":null,"nav":[],
"footer":{"columns":[],"social":[],"note":""},"home":{"eyebrow":"","headline":"","body":"","cta":null},"seo":{"title":"NORAVE","title_template":"%s | NORAVE","description":""}}`,
			func(t *testing.T, s Site) {
				if s.Announcement != nil || s.Home.Hero != nil || s.Home.CTA != nil {
					t.Fatalf("want nils: %+v", s)
				}
			}, false},
		{"missing lists become empty lists", `{"brand":{"name":"NORAVE"},"footer":{"columns":[{"title":"Help"}]}}`, func(t *testing.T, s Site) {
			if s.Nav == nil || s.Footer.Social == nil || s.Footer.Columns == nil || s.Footer.Columns[0].Links == nil {
				t.Fatal("lists must not be nil")
			}
			b, _ := json.Marshal(s)
			for _, k := range []string{`"nav":null`, `"social":null`, `"columns":null`, `"links":null`} {
				if strings.Contains(string(b), k) {
					t.Fatalf("%s in %s", k, b)
				}
			}
		}, false},
		{"malformed JSON is an error", `{"brand":`, nil, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s, err := Decode([]byte(tc.payload))
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v", err)
			}
			if tc.check != nil {
				tc.check(t, s)
			}
		})
	}
}

func TestPGSource(t *testing.T) {
	ctx := context.Background()
	if _, err := (PGSource{Q: &fakeReader{err: pgx.ErrNoRows}}).Site(ctx); !errors.Is(err, ErrNotPublished) {
		t.Fatalf("no row: %v", err)
	}
	if _, err := (PGSource{Q: &fakeReader{payload: `{"brand":{"name":""}}`}}).Site(ctx); !errors.Is(err, ErrNotPublished) {
		t.Fatalf("a blank brand name must count as not published: %v", err)
	}
	if _, err := (PGSource{Q: &fakeReader{payload: `nope`}}).Site(ctx); err == nil || errors.Is(err, ErrNotPublished) {
		t.Fatalf("a broken payload must be an error, never a partial page: %v", err)
	}
	if _, err := (PGSource{Q: &fakeReader{err: errors.New("down")}}).Site(ctx); err == nil || errors.Is(err, ErrNotPublished) {
		t.Fatalf("a database error must not look like not published: %v", err)
	}
	s, err := (PGSource{Q: &fakeReader{payload: fullPayload}}).Site(ctx)
	if err != nil || s.Preview || s.Home.Headline != "Ride in style" {
		t.Fatalf("published: %+v %v", s, err)
	}
}

func TestPickSource(t *testing.T) {
	ctx := context.Background()
	published, empty := &fakeReader{payload: fullPayload}, &fakeReader{err: pgx.ErrNoRows}
	cases := []struct {
		name        string
		dev         bool
		q           Reader
		wantPreview bool
		wantErr     error
	}{
		{"dev with a published row", true, published, false, nil},
		{"dev without a row falls back to the preview", true, empty, true, nil},
		{"dev without a database", true, nil, true, nil},
		{"staging with a row", false, published, false, nil},
		{"staging without a row shows opening soon", false, empty, false, ErrNotPublished},
		{"staging without a database", false, nil, false, ErrNotPublished},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			src, err := PickSource(tc.dev, tc.q)
			if err != nil {
				t.Fatal(err)
			}
			s, err := src.Site(ctx)
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err = %v, want %v", err, tc.wantErr)
			}
			if err == nil && s.Preview != tc.wantPreview {
				t.Fatalf("preview = %v", s.Preview)
			}
		})
	}
}

func TestPublishedSiteHeaderAndCache(t *testing.T) {
	q := &fakeReader{payload: fullPayload}
	cache := readcache.New(true, nil)
	h := httpapi.NewRouter(httpapi.Deps{
		Env: "development", RequestTimeout: time.Second, RateLimitPerMin: 100, Started: time.Now(),
		Mount: func(r chi.Router) { Routes(r, PGSource{Q: q}, cache) },
	})
	for i := 0; i < 2; i++ {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/site", nil))
		if rec.Code != 200 || rec.Header().Get("Cache-Control") != PublishedCacheControl || !strings.Contains(rec.Body.String(), `"preview":false`) {
			t.Fatalf("got %d %q %s", rec.Code, rec.Header().Get("Cache-Control"), rec.Body.String())
		}
	}
	if q.calls != 1 {
		t.Fatalf("the second read must come from the cache, database calls = %d", q.calls)
	}
	cache.PurgeTags([]string{readcache.SiteTag})
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/site", nil))
	if q.calls != 2 {
		t.Fatal("after a purge the site is read again")
	}
}

func TestDecodeContact(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":"ESTD 2026"},"contact":{"email":"care@example.com","phone":"","hours":"","grievance":{"name":"Asha Rao"},"questions":[{"question":"When?","answer":"Soon."}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	if s.Contact.Email != "care@example.com" || len(s.Contact.Questions) != 1 || s.Contact.Questions[0].Answer != "Soon." || s.Brand.Tagline != "ESTD 2026" {
		t.Errorf("decoded %+v", s)
	}
	old, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || old.Contact.Email != "" || old.Contact.Questions != nil {
		t.Errorf("a site published before contact details should read as empty: %+v %v", old.Contact, err)
	}
}

func TestDecodeFonts(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"fonts":{"heading":"playfair","body":"manrope"}}`))
	if err != nil || s.Fonts != (Fonts{Heading: "playfair", Body: "manrope"}) {
		t.Errorf("decoded %+v %v", s.Fonts, err)
	}
	old, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || old.Fonts != (Fonts{}) {
		t.Errorf("a site published before fonts should read as empty: %+v %v", old.Fonts, err)
	}
}

// The website shows its own questions while none were saved, and none when the team took every one off, so the answer
// must keep the two apart.
func TestContactQuestionsKeepNeverSetApartFromNone(t *testing.T) {
	for body, want := range map[string]string{
		`{"brand":{"name":"NORAVE","tagline":""},"contact":{"email":"care@example.com"}}`:                `"hours":""}`,
		`{"brand":{"name":"NORAVE","tagline":""},"contact":{"email":"care@example.com","questions":[]}}`: `"questions":[]`,
	} {
		s, err := Decode([]byte(body))
		if err != nil {
			t.Fatal(err)
		}
		out, err := json.Marshal(s.Contact)
		if err != nil || !strings.Contains(string(out), want) {
			t.Errorf("%s: got %s %v, want %s", body, out, err, want)
		}
	}
}

func TestDecodeTheme(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"theme":{"greys":"warm","accent":"ink"}}`))
	if err != nil || s.Theme != (Theme{Greys: "warm", Accent: AccentInk}) {
		t.Errorf("decoded %+v %v", s.Theme, err)
	}
	old, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || old.Theme != (Theme{Accent: AccentRed}) {
		t.Errorf("a site published before greys and the accent should read as empty greys and the red accent: %+v %v", old.Theme, err)
	}
	odd, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"theme":{"greys":"","accent":"gold"}}`))
	if err != nil || odd.Theme.Accent != AccentRed {
		t.Errorf("an accent this store does not know should read as red: %+v %v", odd.Theme, err)
	}
}

func TestDecodeDesign(t *testing.T) {
	for in, want := range map[string]string{
		`"design":"team",`:     DesignTeam,
		`"design":"everyone",`: DesignEveryone,
		`"design":"current",`:  DesignCurrent,
		`"design":"v3",`:       DesignCurrent, // a value this store does not know never shows shoppers something new
		`"design":"",`:         DesignCurrent,
		``:                     DesignCurrent, // a site published before the switch
	} {
		s, err := Decode([]byte(`{` + in + `"brand":{"name":"NORAVE","tagline":""}}`))
		if err != nil || s.Design != want {
			t.Errorf("%s decoded as %q %v, want %q", in, s.Design, err, want)
		}
	}
}

func TestDecodeModeAndRedirects(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"mode":{"state":"maintenance","title":"Back soon","body":""},"redirects":[{"from":"/products/old","to":"/products/new"}]}`))
	if err != nil || s.Mode.State != "maintenance" || len(s.Redirects) != 1 || s.Redirects[0].To != "/products/new" {
		t.Errorf("decoded %+v %+v %v", s.Mode, s.Redirects, err)
	}
	old, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || old.Mode.State != "" || old.Redirects == nil || len(old.Redirects) != 0 {
		t.Errorf("a site published before modes and redirects reads as open with none: %+v %+v %v", old.Mode, old.Redirects, err)
	}
}

func TestDecodeCapturesPages(t *testing.T) {
	cases := []struct {
		name    string
		payload string
		want    string
	}{
		{"pages kept raw", `{"brand":{"name":"N"},"pages":{"home":{"sections":[]},"list":[]}}`, `{"home":{"sections":[]},"list":[]}`},
		{"no pages key", `{"brand":{"name":"N"}}`, ``},
		{"null pages", `{"brand":{"name":"N"},"pages":null}`, ``},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s, err := Decode([]byte(c.payload))
			if err != nil {
				t.Fatal(err)
			}
			if string(s.Pages) != c.want {
				t.Fatalf("pages = %q, want %q", s.Pages, c.want)
			}
			out, _ := json.Marshal(s)
			if strings.Contains(string(out), `"pages"`) {
				t.Fatalf("pages must stay out of /v1/site: %s", out)
			}
		})
	}
}

func TestDecodeNotice(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"notice":{"text":"We count visits.","allow":"Allow","day":"Only today"}}`))
	if err != nil || s.Notice != (Notice{Text: "We count visits.", Allow: "Allow", Day: "Only today"}) {
		t.Errorf("notice = %+v, err %v", s.Notice, err)
	}
	// Missing, partial and published-before-notices sites answer empty strings, never null.
	for _, payload := range []string{
		`{"brand":{"name":"NORAVE","tagline":""}}`,
		`{"brand":{"name":"NORAVE","tagline":""},"notice":{"text":"Hi"}}`,
	} {
		s, err := Decode([]byte(payload))
		if err != nil {
			t.Fatal(err)
		}
		out, _ := json.Marshal(s.Notice)
		if payload[len(payload)-6:] == `"Hi"}}` {
			if string(out) != `{"text":"Hi","allow":"","day":""}` {
				t.Errorf("partial notice = %s", out)
			}
		} else if string(out) != `{"text":"","allow":"","day":""}` {
			t.Errorf("missing notice = %s", out)
		}
	}
}

func TestDecodeCheckout(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"checkout":{"lede":"Three steps.","note2_title":"Free delivery","closing":"Each piece is numbered."}}`))
	if err != nil || s.Checkout != (Checkout{Lede: "Three steps.", Note2Title: "Free delivery", Closing: "Each piece is numbered."}) {
		t.Errorf("checkout = %+v, err %v", s.Checkout, err)
	}
	// Published before the words existed: empty strings, so the website uses its own words.
	s, err = Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || s.Checkout != (Checkout{}) {
		t.Errorf("missing checkout = %+v, err %v", s.Checkout, err)
	}
}

func TestDecodeNotify(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"notify":{"button":"Tell me","line":"We **only** tell you.","done":"Done."}}`))
	if err != nil || s.Notify != (Notify{Button: "Tell me", Line: "We **only** tell you.", Done: "Done."}) {
		t.Errorf("notify = %+v, err %v", s.Notify, err)
	}
	// Published before the words existed: empty strings, never null.
	s, err = Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	out, _ := json.Marshal(s.Notify)
	if err != nil || string(out) != `{"button":"","line":"","done":""}` {
		t.Errorf("missing notify = %s, err %v", out, err)
	}
}

func TestDecodeFrame(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"frame":{"dock_bag":"Basket","search_placeholder":"Find a piece","search_label":"Find","promise_2":"Two exchanges","delivery_3":"Tracked all the way","delivery_read":"In full","stock_left":"Just {count} remain","offer_ends":"Offer until {date}","preorder_promise":"Yours, or every rupee back","journal_intro":"Care, from the house"}}`))
	if err != nil || s.Frame != (Frame{DockBag: "Basket", SearchPlaceholder: "Find a piece", SearchLabel: "Find", Promise2: "Two exchanges", Delivery3: "Tracked all the way", DeliveryRead: "In full", StockLeft: "Just {count} remain", OfferEnds: "Offer until {date}", PreorderPromise: "Yours, or every rupee back", JournalIntro: "Care, from the house"}) {
		t.Errorf("frame = %+v, err %v", s.Frame, err)
	}
	// Published before the words existed: empty strings, so the website uses its own words.
	s, err = Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || s.Frame != (Frame{}) {
		t.Errorf("missing frame = %+v, err %v", s.Frame, err)
	}
}

func TestDecodeApp(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"app":{"on":true,"words":{"title":"Close by"}}}`))
	if err != nil || !s.App.On || s.App.Words["title"] != "Close by" {
		t.Errorf("app = %+v, err %v", s.App, err)
	}
	// Published before the card existed: off, with no words.
	s, err = Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || s.App.On || len(s.App.Words) != 0 {
		t.Errorf("missing app = %+v, err %v", s.App, err)
	}
}

func TestDecodeSeason(t *testing.T) {
	s, err := Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""},"season":{"look":"dates","christmas":{"from":"2026-12-19T18:30:00Z","to":"2026-12-31T18:29:00Z"},"where":{"home":true,"rail":false},"midnight":{"on":true,"product":"a-hat"},"words":{"new_year":{"button":"Step in","closing":"Good night.","ribbon":"Cheers / Welcome in"}},"men_only":true,"words_women":{"christmas":{"line":"For her."}}}}`))
	if err != nil || s.Season.Look != "dates" || s.Season.Christmas.To != "2026-12-31T18:29:00Z" || !s.Season.Where["home"] || s.Season.Where["rail"] || s.Season.Midnight.Product != "a-hat" || s.Season.Words.NewYear != (SeasonWords{Button: "Step in", Closing: "Good night.", Ribbon: "Cheers / Welcome in"}) || !s.Season.MenOnly || s.Season.WordsWomen.Christmas.Line != "For her." {
		t.Errorf("season = %+v, err %v", s.Season, err)
	}
	// Published before the season existed: the everyday store.
	s, err = Decode([]byte(`{"brand":{"name":"NORAVE","tagline":""}}`))
	if err != nil || s.Season.Look != SeasonOff {
		t.Errorf("missing season = %+v, err %v", s.Season, err)
	}
	// A value of the wrong kind costs the look, never the store.
	s, err = Decode([]byte(`{"brand":{"name":"NORAVE","tagline":"Kept"},"season":{"look":"christmas","evening":"on"}}`))
	if err != nil || s.Season.Look != SeasonOff || s.Brand.Tagline != "Kept" {
		t.Errorf("odd season = %+v, err %v", s, err)
	}
}
