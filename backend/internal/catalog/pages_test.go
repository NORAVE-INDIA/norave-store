package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

const coverSizes = `[{"ratio":"orig","width":800,"height":600,"key":"media/c/orig/800.webp"}]`

var westernID = uid(20)

// The default fake store also knows one collection, "western", and the legal facts of Alpha.

func (fakeStore) ListCollections(context.Context) ([]dbq.ListCollectionsRow, error) {
	h, w := int32(600), int32(800)
	return []dbq.ListCollectionsRow{
		{ID: westernID, Slug: sp("western"), Name: sp("Western"), Description: sp("Hats and belts."), CoverAlt: sp("Hats"), CoverWidth: &w, CoverHeight: &h, CoverVariants: []byte(coverSizes)},
		{ID: uid(21), Slug: sp("empty"), Name: sp("Empty"), Description: sp("")},
	}, nil
}

func (fakeStore) GetCollectionBySlug(_ context.Context, slug *string) (dbq.GetCollectionBySlugRow, error) {
	if *slug != "western" {
		return dbq.GetCollectionBySlugRow{}, pgx.ErrNoRows
	}
	return dbq.GetCollectionBySlugRow{ID: westernID, Slug: sp("western"), Name: sp("Western"), Description: sp("Hats and belts."),
		SeoTitle: sp("Western wear"), SeoDescription: sp("All of it.")}, nil
}

func (fakeStore) ListCollectionProducts(_ context.Context, id pgtype.UUID) ([]dbq.ListCollectionProductsRow, error) {
	if id == uid(21) {
		return nil, nil // "empty" holds no products
	}
	return []dbq.ListCollectionProductsRow{{ID: uid(2), Slug: sp("beta"), Name: sp("Beta")}, {ID: uid(1), Slug: sp("alpha"), Name: sp("Alpha")}}, nil
}

func (fakeStore) CountCollectionProducts(context.Context) ([]dbq.CountCollectionProductsRow, error) {
	return []dbq.CountCollectionProductsRow{{CollectionID: westernID, Products: 2}}, nil
}

func (fakeStore) SearchProducts(context.Context, dbq.SearchProductsParams) ([]dbq.SearchProductsRow, error) {
	return []dbq.SearchProductsRow{{ID: uid(1), Slug: sp("alpha"), Name: sp("Alpha")}, {ID: uid(2), Slug: sp("beta"), Name: sp("Beta")}, {ID: uid(3), Slug: sp("gamma"), Name: sp("Gamma")}}, nil
}

func (fakeStore) SearchCollections(context.Context, string) ([]dbq.SearchCollectionsRow, error) {
	return []dbq.SearchCollectionsRow{{Slug: sp("western"), Name: sp("Western")}}, nil
}

// Beta has an open batch with 3 of 10 reserved; Gamma's batch is full.
func (fakeStore) GetProductBatch(_ context.Context, id pgtype.UUID) (dbq.GetProductBatchRow, error) {
	switch id {
	case uid(2):
		return fakeBatch(3, true), nil
	case uid(3):
		return fakeBatch(10, false), nil
	}
	return dbq.GetProductBatchRow{}, pgx.ErrNoRows
}

func (f fakeStore) GetProductBatchBySlug(ctx context.Context, slug string) (dbq.GetProductBatchBySlugRow, error) {
	ids := map[string]pgtype.UUID{"alpha": uid(1), "beta": uid(2), "gamma": uid(3)}
	r, err := f.GetProductBatch(ctx, ids[slug])
	return dbq.GetProductBatchBySlugRow(r), err
}

func fakeBatch(held int32, taking bool) dbq.GetProductBatchRow {
	n, pieces, goAhead, ext := int32(1), int32(10), int32(6), taking
	return dbq.GetProductBatchRow{
		Number: &n, Pieces: &pieces, Held: &held, GoAhead: &goAhead, Extended: &ext, Taking: &taking,
		// The end of 30 Nov 2026 in IST, and dispatch on 15 Jan 2027.
		ClosesAt:   pgtype.Timestamptz{Time: time.Date(2026, 11, 30, 18, 30, 0, 0, time.UTC), Valid: true},
		DispatchBy: pgtype.Date{Time: time.Date(2027, 1, 15, 0, 0, 0, 0, time.UTC), Valid: true},
	}
}

func (fakeStore) GetProductLegal(_ context.Context, id pgtype.UUID) (dbq.CatalogPublicProductLegalV1, error) {
	if id != uid(1) {
		return dbq.CatalogPublicProductLegalV1{}, pgx.ErrNoRows
	}
	c := int32(1)
	return dbq.CatalogPublicProductLegalV1{ID: id, CountryOfOrigin: sp("India"), MakerKind: sp("manufacturer"), MakerName: sp("Maker Co"),
		MakerAddress: sp(""), NetQuantityCount: &c, NetQuantityUnit: sp("pair"),
		MadeOn: pgtype.Date{Time: time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC), Valid: true}, MadeKind: sp("manufacture"), CareEmail: sp("care@example.com")}, nil
}

func (fakeStore) ListCollectionsOfProduct(_ context.Context, id pgtype.UUID) ([]dbq.ListCollectionsOfProductRow, error) {
	if id != uid(1) {
		return nil, nil
	}
	return []dbq.ListCollectionsOfProductRow{{Slug: sp("western"), Name: sp("Western")}}, nil
}

// richStore is a collection of four products with sizes, colours and stock, in the owner's order
// Delta (ready to ship), Alpha (pre-order), Charlie and Bravo (both Notify me).
type richStore struct {
	fakeStore
	patterns []dbq.SearchProductsParams
}

func (richStore) ListCollectionProducts(context.Context, pgtype.UUID) ([]dbq.ListCollectionProductsRow, error) {
	return []dbq.ListCollectionProductsRow{
		{ID: uid(11), Slug: sp("delta"), Name: sp("Delta"), SellState: "ready"}, {ID: uid(12), Slug: sp("alpha"), Name: sp("Alpha"), SellState: "preorder"},
		{ID: uid(13), Slug: sp("charlie"), Name: sp("Charlie")}, {ID: uid(14), Slug: sp("bravo"), Name: sp("Bravo")},
	}, nil
}

func (richStore) ListCatalogVariants(context.Context, []pgtype.UUID) ([]dbq.CatalogPublicVariantsV3, error) {
	v := func(pid pgtype.UUID, size, colour string, price int64, avail int32) dbq.CatalogPublicVariantsV3 {
		return dbq.CatalogPublicVariantsV3{ID: uid(99), ProductID: pid, Sku: sp("S"), Size: sp(size), Colour: sp(colour), PricePaise: &price, Available: &avail, LowStockThreshold: ip(1)}
	}
	// Charlie is on sale (MRP above its price); Alpha's MRP equals its price, which is no offer.
	alpha, charlie := v(uid(12), "36", "black", 20000, 0), v(uid(13), "30", "tan", 20000, 5)
	same, higher := int64(20000), int64(25000)
	alpha.MrpPaise, charlie.MrpPaise = &same, &higher
	return []dbq.CatalogPublicVariantsV3{
		v(uid(11), "32", "black", 30000, 5), v(uid(11), "34", "tan", 30000, 0),
		alpha,
		charlie,
		v(uid(14), "34", "black", 40000, 5), v(uid(14), "34", "", 45000, 5),
	}, nil
}

func (s *richStore) SearchProducts(_ context.Context, a dbq.SearchProductsParams) ([]dbq.SearchProductsRow, error) {
	s.patterns = append(s.patterns, a)
	return []dbq.SearchProductsRow{{ID: uid(12), Slug: sp("alpha"), Name: sp("Alpha")}}, nil
}

func routerFor(store Store, cache *readcache.Cache) http.Handler {
	svc := NewService(store, "https://cdn.test").WithCache(cache)
	return httpapi.NewRouter(httpapi.Deps{
		Env: "development", RateLimitPerMin: 100000, RequestTimeout: time.Second, Started: time.Now(),
		Mount: func(r chi.Router) { Routes(r, svc) },
	})
}

func getFrom(t *testing.T, h http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

func slugs(p CollectionPage) []string {
	out := []string{}
	for _, c := range p.Products {
		out = append(out, c.Slug)
	}
	return out
}

func collectionOf(t *testing.T, h http.Handler, query string) CollectionPage {
	t.Helper()
	rec := getFrom(t, h, "/v1/collections/western?"+query)
	if rec.Code != 200 {
		t.Fatalf("%s: status %d: %s", query, rec.Code, rec.Body)
	}
	var p CollectionPage
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestCollectionsList(t *testing.T) {
	rec := getFrom(t, routerFor(fakeStore{}, nil), "/v1/collections")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var res CollectionsResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if len(res.Collections) != 2 || res.Collections[0].Slug != "western" || res.Collections[0].Count != 2 ||
		res.Collections[0].Cover == nil || res.Collections[0].Cover.Sources[0].Src != "https://cdn.test/media/c/orig/800.webp" {
		t.Fatalf("collections: %+v", res.Collections)
	}
	if e := res.Collections[1]; e.Slug != "empty" || e.Count != 0 || e.Cover != nil {
		t.Errorf("a collection with no products is still listed, with no cover: %+v", e)
	}
	if !strings.Contains(rec.Body.String(), `"cover":null`) {
		t.Error("a missing cover must be null")
	}
}

// coverless is one live collection with no cover of its own; its pieces are Beta then Alpha (fakeStore).
type coverless struct{ fakeStore }

func (coverless) ListCollections(context.Context) ([]dbq.ListCollectionsRow, error) {
	return []dbq.ListCollectionsRow{{ID: uid(22), Slug: sp("boots"), Name: sp("Boots")}}, nil
}

func TestCollectionsListCoverFallsBackToFirstPiece(t *testing.T) {
	var res CollectionsResponse
	_ = json.Unmarshal(getFrom(t, routerFor(coverless{}, nil), "/v1/collections").Body.Bytes(), &res)
	// The round category photos need a picture: the first piece in the owner's order (Beta) lends its photo.
	if len(res.Collections) != 1 || res.Collections[0].Cover == nil || res.Collections[0].Cover.Sources[0].Src != "https://cdn.test/media/x/4x5/640.webp" {
		t.Fatalf("collections: %+v", res.Collections)
	}
}

type coverlessDown struct{ coverless }

func (coverlessDown) ListCollectionProducts(context.Context, pgtype.UUID) ([]dbq.ListCollectionProductsRow, error) {
	return nil, errors.New("down")
}

func TestCollectionsListStandsWhenACoverCannotBeLent(t *testing.T) {
	rec := getFrom(t, routerFor(coverlessDown{}, nil), "/v1/collections")
	var res CollectionsResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if rec.Code != 200 || len(res.Collections) != 1 || res.Collections[0].Cover != nil {
		t.Fatalf("status %d: %+v", rec.Code, res.Collections)
	}
}

func TestCollectionFiltersAndSorts(t *testing.T) {
	h := routerFor(&richStore{}, nil)
	tests := []struct {
		query string
		want  []string
	}{
		{"", []string{"delta", "alpha", "charlie", "bravo"}},
		{"sort=featured", []string{"delta", "alpha", "charlie", "bravo"}},
		{"sort=price_asc", []string{"alpha", "charlie", "delta", "bravo"}},
		{"sort=price_desc", []string{"bravo", "delta", "alpha", "charlie"}},
		{"size=34", []string{"delta", "bravo"}},
		{"size=34&size=30", []string{"delta", "charlie", "bravo"}},
		{"colour=tan", []string{"delta", "charlie"}},
		{"colour=TAN", []string{"delta", "charlie"}},
		{"size=34&colour=tan", []string{"delta"}},
		{"size=34&colour=tan&available=1", []string{}},
		{"size=34&colour=black&available=true", []string{"bravo"}},
		{"colour=black&available=1", []string{"delta", "bravo"}},
		{"available=1", []string{"delta", "charlie", "bravo"}},
		{"size=40", []string{}},
		{"colour=black&sort=price_desc", []string{"bravo", "delta", "alpha"}},
		{"offers=1", []string{"charlie"}},
		{"offers=true&sort=price_desc", []string{"charlie"}},
		{"offers=1&colour=black", []string{}},
		{"offers=0", []string{"delta", "alpha", "charlie", "bravo"}},
		// Starting prices: Delta ₹300, Alpha ₹200, Charlie ₹200, Bravo ₹400; both ends are kept.
		{"min_price=250", []string{"delta", "bravo"}},
		{"max_price=200", []string{"alpha", "charlie"}},
		{"min_price=200&max_price=300", []string{"delta", "alpha", "charlie"}},
		{"min_price=0&max_price=0", []string{"delta", "alpha", "charlie", "bravo"}},
		{"min_price=401", []string{}},
		{"state=ready", []string{"delta"}},
		{"state=ready&state=preorder", []string{"delta", "alpha"}},
		{"state=notify&sort=price_desc", []string{"bravo", "charlie"}},
		// Charlie is 20% below its MRP.
		{"discount=10", []string{"charlie"}},
		{"discount=20", []string{"charlie"}},
		{"discount=21", []string{}},
		{"max_price=250&state=notify&discount=10&offers=1", []string{"charlie"}},
	}
	for _, tc := range tests {
		p := collectionOf(t, h, tc.query)
		if got := slugs(p); !reflect.DeepEqual(got, tc.want) || p.Total != len(tc.want) {
			t.Errorf("%q: got %v total %d, want %v", tc.query, got, p.Total, tc.want)
		}
		if !reflect.DeepEqual(p.Sizes, []string{"30", "32", "34", "36"}) || !reflect.DeepEqual(p.Colours, []string{"black", "tan"}) {
			t.Errorf("%q: sizes %v colours %v should cover the whole collection", tc.query, p.Sizes, p.Colours)
		}
		if p.PriceMinPaise != 20000 || p.PriceMaxPaise != 40000 || !reflect.DeepEqual(p.States, []string{"ready", "preorder", "notify"}) ||
			!reflect.DeepEqual(p.Discounts, []int{10}) {
			t.Errorf("%q: price %d to %d, states %v, discounts %v should cover the whole collection", tc.query, p.PriceMinPaise, p.PriceMaxPaise, p.States, p.Discounts)
		}
	}
	// The card keeps the normal starting price whichever variant matched.
	if c := collectionOf(t, h, "size=34&sort=price_asc").Products; c[0].Slug != "delta" || c[0].PricePaise != 30000 || c[1].PricePaise != 40000 {
		t.Errorf("starting prices: %+v", c)
	}
	p := collectionOf(t, h, "")
	if p.Collection.Name != "Western" || p.Collection.SEOTitle != "Western wear" {
		t.Errorf("head: %+v", p.Collection)
	}
}

func TestCollectionCursorRoundTrip(t *testing.T) {
	h := routerFor(&richStore{}, nil)
	for _, sortBy := range []string{"featured", "price_asc", "price_desc"} {
		all := slugs(collectionOf(t, h, "sort="+sortBy))
		var got []string
		cursor := ""
		for i := 0; i < 10; i++ {
			q := "limit=1&sort=" + sortBy
			if cursor != "" {
				q += "&cursor=" + url.QueryEscape(cursor)
			}
			p := collectionOf(t, h, q)
			got = append(got, slugs(p)...)
			if p.Total != 4 {
				t.Fatalf("total %d", p.Total)
			}
			if cursor = p.NextCursor; cursor == "" {
				break
			}
		}
		if !reflect.DeepEqual(got, all) {
			t.Errorf("%s: pages gave %v, whole list %v", sortBy, got, all)
		}
	}
	// Pages of two, with a filter, end with an empty cursor.
	p := collectionOf(t, h, "limit=2&colour=black")
	if len(p.Products) != 2 || p.NextCursor == "" {
		t.Fatalf("page 1: %+v", p)
	}
	p = collectionOf(t, h, "limit=2&colour=black&cursor="+p.NextCursor)
	if !reflect.DeepEqual(slugs(p), []string{"bravo"}) || p.NextCursor != "" {
		t.Errorf("page 2: %v next %q", slugs(p), p.NextCursor)
	}
}

func TestCollectionBadInput(t *testing.T) {
	h := routerFor(&richStore{}, nil)
	first := collectionOf(t, h, "limit=1&sort=price_asc")
	many := strings.Repeat("&size=a", 13)
	queries := map[string]string{
		"sort=newest": "BAD_QUERY", "size=": "BAD_QUERY", "colour=" + strings.Repeat("x", 41): "BAD_QUERY",
		many[1:]: "BAD_QUERY", "available=2": "BAD_QUERY", "offers=2": "BAD_QUERY",
		"min_price=x": "BAD_QUERY", "min_price=-1": "BAD_QUERY", "max_price=1.5": "BAD_QUERY", "max_price=10000001": "BAD_QUERY",
		"min_price=500&max_price=100": "BAD_QUERY", "state=soon": "BAD_QUERY", "state=": "BAD_QUERY", "discount=0": "BAD_QUERY",
		"discount=91": "BAD_QUERY", "discount=x": "BAD_QUERY", "limit=0": "BAD_QUERY", "limit=49": "BAD_QUERY", "limit=x": "BAD_QUERY",
		"cursor=!!!": "BAD_CURSOR", // not made by us
		"cursor=e30": "BAD_CURSOR", // valid base64, no content
		"sort=price_desc&cursor=" + first.NextCursor: "BAD_CURSOR", // made for another sort
		"cursor=" + first.NextCursor:                 "BAD_CURSOR", // featured, not price_asc
	}
	for q, code := range queries {
		rec := getFrom(t, h, "/v1/collections/western?"+q)
		if rec.Code != 400 || !strings.Contains(rec.Body.String(), `"`+code+`"`) || !strings.Contains(rec.Body.String(), `"fields"`) {
			t.Errorf("%s: status %d body %s", q, rec.Code, rec.Body)
		}
	}
	for _, slug := range []string{"nope", "Bad_Slug", strings.Repeat("a", 121)} {
		rec := getFrom(t, h, "/v1/collections/"+slug)
		if rec.Code != 404 || !strings.Contains(rec.Body.String(), `"NOT_FOUND"`) {
			t.Errorf("%s: status %d body %s", slug, rec.Code, rec.Body)
		}
	}
}

func TestOrderSizes(t *testing.T) {
	tests := []struct{ in, want []string }{
		{[]string{"34", "30", "32"}, []string{"30", "32", "34"}},
		{[]string{"UK 10", "UK 8", "UK 9"}, []string{"UK 8", "UK 9", "UK 10"}},
		{[]string{"10", "UK 8", "9.5"}, []string{"UK 8", "9.5", "10"}},
		{[]string{"XL", "s", "XXS", "M", "XXXL", "L", "XXL", "XS"}, []string{"XXS", "XS", "s", "M", "L", "XL", "XXL", "XXXL"}},
		{[]string{"One size"}, []string{"One size"}},
		// Mixed kinds, as on the shop page: number sizes by number, then the letter ladder, then words as they came.
		{[]string{"M", "32", "S"}, []string{"32", "S", "M"}},
		{[]string{"One size", "34", "32", "38", "UK 4", "UK 10", "UK 5", "S", "M", "L"}, []string{"UK 4", "UK 5", "UK 10", "32", "34", "38", "S", "M", "L", "One size"}},
		{[]string{"Free", "L", "One size", "8"}, []string{"8", "L", "Free", "One size"}},
		// Each prefix keeps its own scale, before plain numbers.
		{[]string{"7", "UK 8", "32", "EU 41", "UK 9"}, []string{"EU 41", "UK 8", "UK 9", "7", "32"}},
		{[]string{"Small", "Large"}, []string{"Small", "Large"}},
		{[]string{}, []string{}},
	}
	for _, tc := range tests {
		if got := orderSizes(tc.in); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%v: got %v want %v", tc.in, got, tc.want)
		}
	}
}

func TestSearchRules(t *testing.T) {
	for in, want := range map[string]struct {
		q  string
		ok bool
	}{
		"  hat ":                 {"hat", true},
		"cowboy    hat":          {"cowboy hat", true},
		"a":                      {"a", false},
		"  a  ":                  {"a", false},
		"éé":                     {"éé", true}, // two characters, four bytes
		strings.Repeat("a", 160): {strings.Repeat("a", 160), true},
		strings.Repeat("a", 161): {strings.Repeat("a", 161), false},
		"":                       {"", false},
	} {
		if q, ok := NormaliseSearch(in); q != want.q || ok != want.ok {
			t.Errorf("%q: got %q %v", in, q, ok)
		}
	}
	if got := likeEscape(`50%_off\`); got != `50\%\_off\\` {
		t.Errorf("escape: %s", got)
	}
}

func TestSearchEndpoint(t *testing.T) {
	st := &richStore{}
	h := routerFor(st, nil)
	rec := getFrom(t, h, "/v1/search?q=%20100%25_Off%5C%20%20x&limit=1")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if len(st.patterns) != 1 || st.patterns[0].Pattern != `%100\%\_Off\\ x%` || st.patterns[0].PrefixPattern != `100\%\_Off\\ x%` {
		t.Errorf("patterns: %+v", st.patterns)
	}
	var res SearchResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if res.Query != `100%_Off\ x` || len(res.Products) != 1 || res.Total != 1 || len(res.Collections) != 1 || res.Collections[0].Slug != "western" {
		t.Errorf("response: %+v", res)
	}

	// Three matches, a page of two: the total still says three.
	rec = getFrom(t, routerFor(fakeStore{}, nil), "/v1/search?q=al&limit=2")
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if len(res.Products) != 2 || res.Total != 3 {
		t.Errorf("limit: %+v", res)
	}
	rec = getFrom(t, routerFor(fakeStore{}, nil), "/v1/search?q=al")
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if len(res.Products) != 3 {
		t.Errorf("default limit: %+v", res)
	}
	for _, q := range []string{"q=a", "q=", "q=%20%20", "", "q=" + strings.Repeat("a", 161), "q=hat&limit=0", "q=hat&limit=25", "q=hat&limit=x"} {
		rec := getFrom(t, h, "/v1/search?"+q)
		if rec.Code != 400 || !strings.Contains(rec.Body.String(), `"BAD_QUERY"`) || !strings.Contains(rec.Body.String(), `"fields"`) {
			t.Errorf("%s: status %d body %s", q, rec.Code, rec.Body)
		}
	}
}

// saleSearch finds Delta, Alpha and Charlie; only Charlie is on sale (richStore's prices).
type saleSearch struct{ richStore }

func (*saleSearch) SearchProducts(context.Context, dbq.SearchProductsParams) ([]dbq.SearchProductsRow, error) {
	return []dbq.SearchProductsRow{{ID: uid(11), Slug: sp("delta"), Name: sp("Delta")}, {ID: uid(12), Slug: sp("alpha"), Name: sp("Alpha")}, {ID: uid(13), Slug: sp("charlie"), Name: sp("Charlie")}}, nil
}

func TestSearchOffers(t *testing.T) {
	h := routerFor(&saleSearch{}, readcache.New(true, time.Now))
	var all, offers SearchResponse
	_ = json.Unmarshal(getFrom(t, h, "/v1/search?q=al&limit=1").Body.Bytes(), &all)
	// Asked after the plain search with the same text and limit: the cache must keep the two apart.
	_ = json.Unmarshal(getFrom(t, h, "/v1/search?q=al&limit=1&offers=1").Body.Bytes(), &offers)
	if all.Total != 3 || len(all.Products) != 1 || all.Products[0].Slug != "delta" {
		t.Errorf("all: %+v", all)
	}
	// The sale piece is the last match, past the limit of one, and is still found.
	if offers.Total != 1 || len(offers.Products) != 1 || offers.Products[0].Slug != "charlie" {
		t.Errorf("offers: %+v", offers)
	}
	if rec := getFrom(t, h, "/v1/search?q=al&offers=yes"); rec.Code != 400 || !strings.Contains(rec.Body.String(), `"offers"`) {
		t.Errorf("offers=yes: %d %s", rec.Code, rec.Body)
	}
}

func TestSearchCacheKeepsEachSpelling(t *testing.T) {
	h := routerFor(&richStore{}, readcache.New(true, time.Now))
	var a, b SearchResponse
	_ = json.Unmarshal(getFrom(t, h, "/v1/search?q=Hat").Body.Bytes(), &a)
	_ = json.Unmarshal(getFrom(t, h, "/v1/search?q=hAT").Body.Bytes(), &b)
	if a.Query != "Hat" || b.Query != "hAT" {
		t.Errorf("queries %q %q", a.Query, b.Query)
	}
}

func TestBuildLegal(t *testing.T) {
	if buildLegal(dbq.CatalogPublicProductLegalV1{CountryOfOrigin: sp(" "), MakerName: sp("")}) != nil {
		t.Error("nothing filled in must be null")
	}
	zero := int32(0)
	if buildLegal(dbq.CatalogPublicProductLegalV1{NetQuantityCount: &zero}) != nil {
		t.Error("a zero count is nothing")
	}
	row, _ := fakeStore{}.GetProductLegal(context.Background(), uid(1))
	l := buildLegal(row)
	if l == nil || *l.MadeOn != "2026-03" || *l.NetQuantityCount != 1 || *l.CountryOfOrigin != "India" || l.MakerAddress != nil || l.CareName != nil || *l.CareEmail != "care@example.com" {
		t.Fatalf("legal: %+v", l)
	}
	b, _ := json.Marshal(l)
	if strings.Contains(string(b), `""`) || !strings.Contains(string(b), `"maker_address":null`) {
		t.Errorf("json %s", b)
	}
}

func TestProductShowsLegalAndCollections(t *testing.T) {
	h := routerFor(fakeStore{}, nil)
	var res ProductResponse
	_ = json.Unmarshal(getFrom(t, h, "/v1/products/alpha").Body.Bytes(), &res)
	if res.Product.Legal == nil || *res.Product.Legal.MadeOn != "2026-03" ||
		len(res.Product.Collections) != 1 || res.Product.Collections[0].Slug != "western" {
		t.Errorf("alpha: %+v", res.Product)
	}
	body := getFrom(t, h, "/v1/products/beta").Body.String()
	if !strings.Contains(body, `"legal":null`) || !strings.Contains(body, `"collections":[]`) {
		t.Errorf("beta needs legal null and an empty collection list: %s", body)
	}
}

func TestCacheTagsClearThePages(t *testing.T) {
	westernUUID := uidText(20)
	tests := []struct {
		name string
		path string
		tags []string
	}{
		{"collection page", "/v1/collections/western", []string{"collection:western", "collection:" + westernUUID, "collections", "products"}},
		{"collection list", "/v1/collections", []string{"collections", "products"}},
		{"search", "/v1/search?q=al", []string{"collections", "products"}},
	}
	for _, tc := range tests {
		for _, tag := range tc.tags {
			c := readcache.New(true, time.Now)
			h := routerFor(fakeStore{}, c)
			if rec := getFrom(t, h, tc.path); rec.Code != 200 {
				t.Fatalf("%s: status %d", tc.name, rec.Code)
			}
			if n := c.PurgeTags([]string{tag}); n != 1 {
				t.Errorf("%s: tag %q cleared %d entries, want 1", tc.name, tag, n)
			}
		}
	}
	// A product page clears on its own tags and on any collection change, since it names its collections.
	for _, tag := range []string{"product:alpha", "product:" + uidText(1), "collections"} {
		c := readcache.New(true, time.Now)
		getFrom(t, routerFor(fakeStore{}, c), "/v1/products/alpha")
		if n := c.PurgeTags([]string{tag}); n != 1 {
			t.Errorf("product tag %q cleared %d, want 1", tag, n)
		}
	}
}

func (fakeStore) ListCollectionMembers(context.Context) ([]dbq.ListCollectionMembersRow, error) {
	return nil, nil
}
