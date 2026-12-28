package catalog

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/understand"
)

// shelfStore is a small store like NORAVÉ's: three boots, a felt hat and a belt in three collections.
type shelfStore struct{ fakeStore }

var (
	bootsID, hatsID, beltsID = uid(40), uid(41), uid(42)
	chelsea, cowboy, rodeo   = uid(31), uid(32), uid(33)
	feltHat, belt            = uid(34), uid(35)
)

func (shelfStore) ListCatalogProducts(context.Context, dbq.ListCatalogProductsParams) ([]dbq.ListCatalogProductsRow, error) {
	p := func(id pgtype.UUID, slug, name, desc string) dbq.ListCatalogProductsRow {
		return dbq.ListCatalogProductsRow{ID: id, Slug: sp(slug), Name: sp(name), Description: sp(desc), SellState: "ready"}
	}
	return []dbq.ListCatalogProductsRow{
		p(chelsea, "chelsea-boot", "Chelsea Boot", "Black calf leather, made for weddings and evenings."),
		p(cowboy, "cowboy-boot", "Cowboy Boot", "Hand tooled brown leather."),
		p(belt, "leather-belt", "Leather Belt", "Full grain, solid brass buckle."),
		p(feltHat, "felt-hat", "Felt Hat", "A wide brim in soft felt."),
		p(rodeo, "rodeo-boot", "Rodeo Boot", "Tan suede for the ranch."),
	}, nil
}

func (shelfStore) ListCatalogVariants(context.Context, []pgtype.UUID) ([]dbq.CatalogPublicVariantsV3, error) {
	v := func(pid pgtype.UUID, size, colour string, price int64, avail int32) dbq.CatalogPublicVariantsV3 {
		return dbq.CatalogPublicVariantsV3{ID: uid(99), ProductID: pid, Sku: sp("S"), Size: sp(size), Colour: sp(colour), PricePaise: &price, Available: &avail, LowStockThreshold: ip(1)}
	}
	sale, mrp := v(chelsea, "UK 8", "Black", 450000, 5), int64(500000)
	sale.MrpPaise = &mrp
	return []dbq.CatalogPublicVariantsV3{
		sale, v(chelsea, "UK 9", "Black", 450000, 0),
		v(cowboy, "UK 9", "Brown", 520000, 3),
		v(rodeo, "UK 9", "Tan", 390000, 0),
		v(feltHat, "M", "Black", 300000, 2), v(feltHat, "L", "Grey", 300000, 2),
		v(belt, "32", "Black", 150000, 4), v(belt, "34", "Brown", 150000, 4),
	}, nil
}

func (shelfStore) ListCatalogImages(context.Context, []pgtype.UUID) ([]dbq.ListCatalogImagesRow, error) {
	return nil, nil
}

func (shelfStore) ListCollections(context.Context) ([]dbq.ListCollectionsRow, error) {
	return []dbq.ListCollectionsRow{
		{ID: bootsID, Slug: sp("boots"), Name: sp("Boots")}, {ID: hatsID, Slug: sp("hats"), Name: sp("Hats")}, {ID: beltsID, Slug: sp("belts"), Name: sp("Belts")},
	}, nil
}

func (shelfStore) ListCollectionProducts(context.Context, pgtype.UUID) ([]dbq.ListCollectionProductsRow, error) {
	return nil, nil
}

func (shelfStore) CountCollectionProducts(context.Context, string) ([]dbq.CountCollectionProductsRow, error) {
	return []dbq.CountCollectionProductsRow{{CollectionID: bootsID, Products: 3}, {CollectionID: hatsID, Products: 1}, {CollectionID: beltsID, Products: 1}}, nil
}

func (shelfStore) ListCollectionMembers(context.Context) ([]dbq.ListCollectionMembersRow, error) {
	m := func(id pgtype.UUID, slug, name string) dbq.ListCollectionMembersRow {
		return dbq.ListCollectionMembersRow{ProductID: id, Slug: sp(slug), Name: sp(name)}
	}
	// The felt hat sits in no collection: its own name still makes it a hat.
	return []dbq.ListCollectionMembersRow{m(chelsea, "boots", "Boots"), m(cowboy, "boots", "Boots"), m(rodeo, "boots", "Boots"), m(belt, "belts", "Belts")}, nil
}

func cardSlugs(cs []Card) []string {
	out := []string{}
	for _, c := range cs {
		out = append(out, c.Slug)
	}
	return out
}

// Long searches read with the plain rules against the shelf: what is found, in what order, and what was let go.
func TestFindReadsLongSearches(t *testing.T) {
	svc := NewService(shelfStore{}, "https://cdn.test")
	cases := []struct {
		name, said string
		drop       []string
		offers     bool
		want       []string
		dropped    []string
	}{
		{"the owner's example: no boot in size 32, so the size is let go", "I want to buy a black color boots for weddings and my size is 32",
			nil, false, []string{"chelsea-boot"}, []string{"sizes"}},
		{"only the price is let go when it alone was in the way", "brown boots uk 9 under 5k",
			nil, false, []string{"cowboy-boot"}, []string{"price"}},
		{"cheapest first, only what can ship", "cheapest boots in stock",
			nil, false, []string{"chelsea-boot", "cowboy-boot"}, []string{}},
		{"on sale", "boots on sale please",
			nil, false, []string{"chelsea-boot"}, []string{}},
		{"Hinglish", "kaale boot shaadi ke liye",
			nil, false, []string{"chelsea-boot"}, []string{}},
		{"a piece outside its collection", "a soft felt hat for a party",
			nil, false, []string{"felt-hat"}, []string{}},
		{"the occasion ranks, never hides", "boots for a wedding please",
			nil, false, []string{"chelsea-boot", "cowboy-boot", "rodeo-boot"}, []string{}},
		{"the dearest first", "most expensive boots you have",
			nil, false, []string{"cowboy-boot", "chelsea-boot", "rodeo-boot"}, []string{}},
		{"a colour nobody sells: every colour instead", "maroon boots for me",
			nil, false, []string{"chelsea-boot", "cowboy-boot", "rodeo-boot"}, []string{"colours"}},
		{"a piece the store does not sell: nothing, nothing let go", "a red leather wallet please",
			nil, false, []string{}, []string{}},
		{"vague: nothing read, nothing shown", "I want to buy something",
			nil, false, []string{}, []string{}},
		{"the shopper closed the colour chip", "I want to buy a black color boots for weddings and my size is 32",
			[]string{"colours"}, false, []string{"chelsea-boot", "cowboy-boot", "rodeo-boot"}, []string{"sizes"}},
		{"the page's Offers chip joins the reading", "black boots for weddings",
			nil, true, []string{"chelsea-boot"}, []string{}},
		{"an extra word is let go while the kind is known", "comfortable black boots please",
			nil, false, []string{"chelsea-boot"}, []string{"words"}},
		{"a price range", "anything between 1000 and 3500 rupees please",
			nil, false, []string{"leather-belt", "felt-hat"}, []string{}},
		{"a greeting to the mic is no search", "Hello, hello, are you listening me",
			nil, false, []string{}, []string{}},
		{"words no piece knows are talk, not a wish", "can you sing a song for me",
			nil, false, []string{}, []string{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res, err := svc.Find(context.Background(), c.said, SideAll, 8, c.offers, false, c.drop)
			if err != nil {
				t.Fatal(err)
			}
			if got := cardSlugs(res.Products); !reflect.DeepEqual(got, c.want) || res.Total != len(c.want) {
				t.Fatalf("found %v (total %d), want %v", got, res.Total, c.want)
			}
			// Nothing found and nothing read: the store invites a piece instead of a chip of the shopper's own talk.
			if len(c.want) == 0 && c.said != "a red leather wallet please" && len(res.Understood.Words) > 0 {
				t.Fatalf("talk was kept as words: %v", res.Understood.Words)
			}
			if res.Understood == nil || res.Understood.By != understand.ByWords || !reflect.DeepEqual(res.Understood.Dropped, c.dropped) {
				t.Fatalf("understood %+v, want dropped %v", res.Understood, c.dropped)
			}
		})
	}
}

// What the owner's example is read as, as the store shows it.
func TestFindSaysWhatItRead(t *testing.T) {
	svc := NewService(shelfStore{}, "https://cdn.test")
	res, err := svc.Find(context.Background(), "black boots for a wedding size 32 under 5000", SideAll, 1, false, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	u := res.Understood
	if len(u.Collections) != 1 || u.Collections[0] != (CollectionRef{Slug: "boots", Name: "Boots"}) || !reflect.DeepEqual(u.Colours, []string{"Black"}) ||
		!reflect.DeepEqual(u.Sizes, []string{"32"}) || u.MaxPaise == nil || *u.MaxPaise != 500000 || u.Occasion != "wedding" {
		t.Fatalf("understood %+v", u)
	}
	if len(res.Products) != 1 || res.Total != 1 || !reflect.DeepEqual(res.Collections, u.Collections) {
		t.Fatalf("products %v total %d collections %v", cardSlugs(res.Products), res.Total, res.Collections)
	}
}

// fakeReader stands in for Groq's reading.
type fakeReader struct {
	ask understand.Ask
	ai  *bool
}

func (f fakeReader) Read(_ context.Context, _ string, v understand.Vocab, ai bool) understand.Reading {
	*f.ai = ai
	if len(v.Collections) != 3 || len(v.Colours) == 0 || len(v.Sizes) == 0 {
		panic("the reader was not given the store's lists")
	}
	return understand.Reading{Ask: f.ask, By: understand.ByAI, Called: true, Model: "m", Ms: 40}
}

// fakeLog keeps the readings written down.
type fakeLog chan dbq.InsertSearchReadingParams

func (f fakeLog) InsertSearchReading(_ context.Context, arg dbq.InsertSearchReadingParams) error {
	f <- arg
	return nil
}

// A sent search is written down with how it was read; a typed one, and a phone number or email in the words, are not.
func TestFindWritesDownSentSearches(t *testing.T) {
	var ai bool
	log := make(fakeLog, 4)
	svc := NewService(shelfStore{}, "https://cdn.test").WithSearchLog(log).
		WithReader(fakeReader{ask: understand.Ask{Collections: []string{"boots"}, Colours: []string{"Tan"}, Sizes: []string{"99"}}, ai: &ai})
	if _, err := svc.Find(context.Background(), "tan riding boots size 99", SideAll, 8, false, true, []string{"price"}); err != nil {
		t.Fatal(err)
	}
	got := <-log
	if got.Words != "tan riding boots size 99" || got.ReadBy != understand.ByAI || !got.GroqCalled || got.Model != "m" || got.DurationMs != 40 ||
		got.Results != 1 || !reflect.DeepEqual(got.Closed, []string{"price"}) || !strings.Contains(string(got.Understood), `"dropped":["sizes"]`) {
		t.Fatalf("written %+v understood %s", got, got.Understood)
	}

	if _, err := svc.Find(context.Background(), "boots for my number 98765 43210", SideAll, 8, false, true, nil); err != nil {
		t.Fatal(err)
	}
	if got := <-log; got.Words != "" || strings.Contains(string(got.Understood), "98765") {
		t.Fatalf("personal words were kept: %q %s", got.Words, got.Understood)
	}

	if _, err := svc.Find(context.Background(), "tan riding boots", SideAll, 8, false, false, nil); err != nil {
		t.Fatal(err)
	}
	// With no reader, a sent search says Groq had no key.
	plain := NewService(shelfStore{}, "https://cdn.test").WithSearchLog(log)
	if _, err := plain.Find(context.Background(), "tan riding boots", SideAll, 8, false, true, nil); err != nil {
		t.Fatal(err)
	}
	if got := <-log; got.ReadBy != understand.ByWords || got.FellBack != understand.NoKey || got.Words != "tan riding boots" {
		t.Fatalf("a typed search was written, or the rules' reason is missing: %+v", got)
	}

	// The same search sent again at once (a double tap) is the one search; with a chip closed it is a new one.
	for _, drop := range [][]string{nil, {"price"}} {
		if _, err := plain.Find(context.Background(), "tan riding boots", SideAll, 8, false, true, drop); err != nil {
			t.Fatal(err)
		}
	}
	if got := <-log; !reflect.DeepEqual(got.Closed, []string{"price"}) {
		t.Fatalf("the repeat was written, or the closed chip was not: %+v", got)
	}

	// Past the minute's share nothing more is written.
	plain.logCap.minute, plain.logCap.used = time.Now().Unix()/60, readingsPerMinute
	if _, err := plain.Find(context.Background(), "tan riding boots for work", SideAll, 8, false, true, nil); err != nil {
		t.Fatal(err)
	}
	select {
	case got := <-log:
		t.Fatalf("written twice or past the cap: %+v", got)
	case <-time.After(50 * time.Millisecond):
	}
}

// Groq's reading is used as it is, and the search says Groq read it.
func TestFindUsesTheReader(t *testing.T) {
	var ai bool
	svc := NewService(shelfStore{}, "https://cdn.test").WithReader(fakeReader{ask: understand.Ask{Collections: []string{"boots"}, Colours: []string{"Tan"}}, ai: &ai})
	res, err := svc.Find(context.Background(), "the sandy coloured riding boots", SideAll, 8, false, true, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !ai || res.Understood.By != understand.ByAI || !reflect.DeepEqual(cardSlugs(res.Products), []string{"rodeo-boot"}) {
		t.Fatalf("ai %v, by %s, found %v", ai, res.Understood.By, cardSlugs(res.Products))
	}
}

// A reader that guesses the wrong collection for a piece the store sells ("a hat" read as Boots) never shows boots.
func TestFindKeepsTheShoppersOwnPiece(t *testing.T) {
	var ai bool
	svc := NewService(shelfStore{}, "https://cdn.test").WithReader(fakeReader{ask: understand.Ask{Collections: []string{"boots"}, Words: []string{"hat"}}, ai: &ai})
	res, err := svc.Find(context.Background(), "kaala hat shaadi ke liye", SideAll, 8, false, true, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(cardSlugs(res.Products), []string{"felt-hat"}) || len(res.Understood.Collections) != 0 {
		t.Fatalf("found %v, collections %v", cardSlugs(res.Products), res.Understood.Collections)
	}
}

// GET /v1/search reads a long search, checks ai and drop, and still matches short words by name.
func TestSearchRouteReadsLongSearches(t *testing.T) {
	h := routerFor(shelfStore{}, nil)
	rec := getFrom(t, h, "/v1/search?q="+strings.ReplaceAll("black boots for a wedding size 32", " ", "+")+"&ai=1&drop=price&drop=occasion")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var res SearchResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil || res.Understood == nil || res.Understood.Occasion != "" {
		t.Fatalf("answer %s (%v)", rec.Body, err)
	}
	for _, bad := range []string{"q=black+boots+please&ai=maybe", "q=black+boots+please&drop=everything", "q=" + strings.Repeat("a", 161)} {
		if rec := getFrom(t, h, "/v1/search?"+bad); rec.Code != http.StatusBadRequest {
			t.Errorf("%s: status %d", bad, rec.Code)
		}
	}
	short := getFrom(t, h, "/v1/search?q=boot")
	if short.Code != http.StatusOK || strings.Contains(short.Body.String(), `"understood"`) {
		t.Fatalf("a short search should match names as before: %d %s", short.Code, short.Body)
	}
}
