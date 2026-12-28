package catalog

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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

func uid(b byte) pgtype.UUID { return pgtype.UUID{Bytes: [16]byte{15: b}, Valid: true} }

func sp(s string) *string { return &s }
func ip(n int32) *int32   { return &n }

// fakeStore holds three products: Alpha (low stock), Beta (in stock), Gamma (sold out).
type fakeStore struct{}

var fakeProducts = []dbq.ListCatalogProductsRow{
	{ID: uid(1), Slug: sp("alpha"), Name: sp("Alpha"), Description: sp("d")},
	{ID: uid(2), Slug: sp("beta"), Name: sp("Beta"), Description: sp("d")},
	{ID: uid(3), Slug: sp("gamma"), Name: sp("Gamma"), Description: sp("d")},
}

func (fakeStore) ListCatalogProducts(_ context.Context, a dbq.ListCatalogProductsParams) ([]dbq.ListCatalogProductsRow, error) {
	var out []dbq.ListCatalogProductsRow
	for _, p := range fakeProducts {
		if *p.Name > a.AfterName && len(out) < int(a.PageSize) {
			out = append(out, p)
		}
	}
	return out, nil
}

func (fakeStore) GetCatalogProductBySlug(_ context.Context, slug *string) (dbq.GetCatalogProductBySlugRow, error) {
	for _, p := range fakeProducts {
		if *p.Slug == *slug {
			row := dbq.GetCatalogProductBySlugRow{ID: p.ID, Slug: p.Slug, Name: p.Name, Description: p.Description}
			if *p.Slug == "alpha" {
				row.SeoTitle, row.SeoDescription = "Alpha belt in full grain leather", "A belt cut from one strip."
				row.MadeFor = "women"
			}
			return row, nil
		}
	}
	return dbq.GetCatalogProductBySlugRow{}, pgx.ErrNoRows
}

func (fakeStore) ListCatalogVariants(context.Context, []pgtype.UUID) ([]dbq.CatalogPublicVariantsV3, error) {
	v := func(pid pgtype.UUID, avail int32, price int64) dbq.CatalogPublicVariantsV3 {
		p := price
		m := price + 10000
		return dbq.CatalogPublicVariantsV3{ID: uid(9), ProductID: pid, Sku: sp("S"), Size: sp("M"), PricePaise: &p, MrpPaise: &m, Available: &avail, LowStockThreshold: ip(3)}
	}
	return []dbq.CatalogPublicVariantsV3{v(uid(1), 2, 50000), v(uid(2), 40, 60000), v(uid(3), 0, 70000)}, nil
}

func (fakeStore) ListCatalogImages(context.Context, []pgtype.UUID) ([]dbq.ListCatalogImagesRow, error) {
	img := func(pid pgtype.UUID, pos int32) dbq.ListCatalogImagesRow {
		return dbq.ListCatalogImagesRow{ProductID: pid, Position: ip(pos), AltText: sp("alt"), Width: ip(100), Height: ip(125),
			Variants: []byte(`[{"ratio":"4x5","width":640,"height":800,"key":"media/x/4x5/640.webp"}]`)}
	}
	return []dbq.ListCatalogImagesRow{img(uid(1), 0), img(uid(1), 1), img(uid(2), 0)}, nil
}

const lookPhoto = `[{"ratio":"orig","width":640,"height":960,"key":"media/l/orig/640.webp"},{"ratio":"4x5","width":640,"height":800,"key":"media/l/4x5/640.webp"}]`

// pin is one piece of a look as the view writes it.
func pin(id byte, x, y string) string {
	return `{"product_id":"` + uidText(id) + `","x":` + x + `,"y":` + y + `}`
}

func uidText(b byte) string {
	return "00000000-0000-0000-0000-0000000000" + string("0123456789abcdef"[b>>4]) + string("0123456789abcdef"[b&15])
}

// fakeLooks is what the view would hold, in runway order. Look 1 tags Alpha, Beta and a product the store no
// longer shows; look 2 tags only that product (so it has no live piece); look 3 has a photo with no usable size;
// look 4 tags Beta alone and has no title.
func fakeLooks() []dbq.CatalogPublicLooksV2 {
	row := func(id byte, pos int32, title, variants string, pieces ...string) dbq.CatalogPublicLooksV2 {
		return dbq.CatalogPublicLooksV2{ID: uid(id), Position: ip(pos), Title: sp(title), AltText: sp("Model wearing the look"), Width: ip(1600), Height: ip(2400),
			Variants: []byte(variants), Pieces: []byte("[" + strings.Join(pieces, ",") + "]"), Shots: []byte("[]")}
	}
	return []dbq.CatalogPublicLooksV2{
		row(0xa1, 0, "Desert dusk", lookPhoto, pin(1, "0.5", "0.4"), pin(2, "0.85", "0.2"), pin(7, "0.3", "0.3")),
		row(0xa2, 1, "Ghost", lookPhoto, pin(7, "0.5", "0.5")),
		row(0xa3, 2, "No photo", `[]`, pin(1, "0.5", "0.5")),
		row(0xa4, 3, "", lookPhoto, pin(2, "1.4", "-0.2")),
	}
}

func (fakeStore) ListLooks(context.Context, string) ([]dbq.CatalogPublicLooksV2, error) {
	return fakeLooks(), nil
}

func (fakeStore) ListLooksWithProduct(_ context.Context, id pgtype.UUID) ([]dbq.CatalogPublicLooksV2, error) {
	var out []dbq.CatalogPublicLooksV2
	for _, l := range fakeLooks() {
		if strings.Contains(string(l.Pieces), uidText(id.Bytes[15])) {
			out = append(out, l)
		}
	}
	return out, nil
}

func (fakeStore) ListCatalogProductsByIDs(_ context.Context, ids []pgtype.UUID) ([]dbq.ListCatalogProductsByIDsRow, error) {
	var out []dbq.ListCatalogProductsByIDsRow
	for _, id := range ids {
		if id == uid(1) {
			out = append(out, dbq.ListCatalogProductsByIDsRow{ID: uid(1), Slug: sp("alpha"), Name: sp("Alpha")})
		}
		if id == uid(2) {
			out = append(out, dbq.ListCatalogProductsByIDsRow{ID: uid(2), Slug: sp("beta"), Name: sp("Beta")})
		}
		if id == uid(3) {
			out = append(out, dbq.ListCatalogProductsByIDsRow{ID: uid(3), Slug: sp("gamma"), Name: sp("Gamma")})
		}
	}
	return out, nil
}

// Alpha is worn with gamma, a piece the store no longer shows, then beta, in that order (U4).
func (fakeStore) ListProductPairs(_ context.Context, id pgtype.UUID) ([]pgtype.UUID, error) {
	if id == uid(1) {
		return []pgtype.UUID{uid(3), uid(8), uid(2)}, nil
	}
	return nil, nil
}

func (fakeStore) ListCatalogProductIDsBySlugs(_ context.Context, slugs []string) ([]pgtype.UUID, error) {
	var out []pgtype.UUID
	for _, p := range fakeProducts {
		for _, s := range slugs {
			if *p.Slug == s {
				out = append(out, p.ID)
			}
		}
	}
	return out, nil
}

// The rail is on with Beta and a product the store no longer shows (not returned by id), in that order.
// fakeRailStyle is the style the fake rail is saved with; a test may change it and put it back.
var fakeRailStyle = "hanging"

func (fakeStore) GetTrendingRail(context.Context, string) (dbq.GetTrendingRailRow, error) {
	on := true
	return dbq.GetTrendingRailRow{Enabled: &on, Eyebrow: sp("Trending"), Heading: sp("On the rail"), Style: sp(fakeRailStyle)}, nil
}

// The clothing rail has its own products: gamma with cut-outs on a hanger, then beta framed on a strap.
func (fakeStore) ListClothingRail(context.Context) ([]dbq.CatalogPublicClothingRailV1, error) {
	cut := []byte(`[{"ratio":"orig","width":640,"height":960,"key":"media/r/orig/640.webp"}]`)
	return []dbq.CatalogPublicClothingRailV1{
		{ProductID: uid(3), Position: ip(0), Hang: sp("hanger"), FrontVariants: cut, FrontWidth: ip(1600), FrontHeight: ip(2400), BackVariants: cut,
			ModelKey: sp("models/01a1cf29-1747-7000-8000-000000000003/0123456789abcdef.glb"), ModelCredit: sp("3D model by Ann, CC BY 4.0")},
		// A key of the wrong shape is never sent to a browser.
		{ProductID: uid(2), Position: ip(1), Hang: sp("strap"), ModelKey: sp("../secrets/x.glb")},
	}, nil
}

func (fakeStore) ListTrendingIDs(context.Context, string) ([]pgtype.UUID, error) {
	return []pgtype.UUID{uid(7), uid(2)}, nil
}

func testRouter() http.Handler {
	svc := NewService(fakeStore{}, "https://cdn.test")
	return httpapi.NewRouter(httpapi.Deps{
		Env: "development", RateLimitPerMin: 1000, RequestTimeout: time.Second, Started: time.Now(),
		Mount: func(r chi.Router) { Routes(r, svc) },
	})
}

func get(t *testing.T, path string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	testRouter().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

func TestListPagesWithCursor(t *testing.T) {
	rec := get(t, "/v1/products?limit=2")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "public, max-age=5" {
		t.Errorf("cache-control %q", cc)
	}
	var page ListResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Products) != 2 || page.NextCursor == "" {
		t.Fatalf("page 1: %+v", page)
	}
	a := page.Products[0]
	if a.Slug != "alpha" || a.Stock != Low || a.PricePaise != 50000 || a.MRPPaise == nil || a.Image == nil || a.HoverImage == nil {
		t.Errorf("alpha card: %+v", a)
	}
	if page.Products[1].HoverImage != nil || page.Products[1].Stock != InStock {
		t.Errorf("beta card: %+v", page.Products[1])
	}

	rec = get(t, "/v1/products?limit=2&cursor="+page.NextCursor)
	var page2 ListResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &page2)
	if len(page2.Products) != 1 || page2.Products[0].Slug != "gamma" || page2.Products[0].Stock != SoldOut || page2.NextCursor != "" {
		t.Fatalf("page 2: %+v", page2)
	}
	if page2.Products[0].Image != nil {
		t.Error("gamma has no image, want null")
	}
}

func TestListBadInput(t *testing.T) {
	for _, q := range []string{"limit=0", "limit=49", "limit=abc", "cursor=!!!", "cursor=e30"} {
		rec := get(t, "/v1/products?"+q)
		if rec.Code != 400 || !strings.Contains(rec.Body.String(), `"BAD_REQUEST"`) || !strings.Contains(rec.Body.String(), `"fields"`) {
			t.Errorf("%s: status %d body %s", q, rec.Code, rec.Body)
		}
	}
}

func TestProductDetail(t *testing.T) {
	rec := get(t, "/v1/products/alpha")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var res ProductResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	p := res.Product
	if p.Slug != "alpha" || len(p.Images) != 2 || len(p.Variants) != 1 || p.Variants[0].Left == nil || *p.Variants[0].Left != 2 {
		t.Errorf("alpha: %+v", p)
	}
	if p.SEOTitle != "Alpha belt in full grain leather" || p.SEODescription != "A belt cut from one strip." {
		t.Errorf("the search title and description written in Mission Control should reach the store: %q %q", p.SEOTitle, p.SEODescription)
	}
	if p.MadeFor != "women" {
		t.Errorf("who the piece is for should reach the store: %q", p.MadeFor)
	}
	if p.Images[0].Sources[0].Src != "https://cdn.test/media/x/4x5/640.webp" {
		t.Errorf("src %s", p.Images[0].Sources[0].Src)
	}
	// The lookbook: the looks this product is tagged in, in runway order. The look with no usable photo is gone,
	// pieces carry name, price, first photo and pin place, and the product that is not live is left out.
	if len(p.Lookbook) != 1 || p.Lookbook[0].ID != uidText(0xa1) || p.Lookbook[0].Title != "Desert dusk" ||
		p.Lookbook[0].Image.Sources[0].Src != "https://cdn.test/media/l/orig/640.webp" || p.Lookbook[0].Image.Height != 960 {
		t.Fatalf("lookbook: %+v", p.Lookbook)
	}
	ps := p.Lookbook[0].Pieces
	if len(ps) != 2 || ps[0].Slug != "alpha" || ps[0].X != 0.5 || ps[0].Y != 0.4 ||
		ps[1].Slug != "beta" || ps[1].PricePaise != 60000 || ps[1].Image == nil || ps[1].X != 0.85 || ps[1].Y != 0.2 {
		t.Errorf("pieces: %+v", ps)
	}
	if !strings.Contains(get(t, "/v1/products/gamma").Body.String(), `"lookbook":[]`) {
		t.Error("a product without a look must say an empty list, not null")
	}
	// Wear it with (U4): the picks in the team's order as cards, the one the store no longer shows left out.
	if len(p.Pairs) != 2 || p.Pairs[0].Slug != "gamma" || p.Pairs[1].Slug != "beta" || p.Pairs[1].PricePaise != 60000 || p.Pairs[1].Image == nil {
		t.Errorf("pairs: %+v", p.Pairs)
	}
	if !strings.Contains(get(t, "/v1/products/gamma").Body.String(), `"pairs":[]`) {
		t.Error("a product with no picks must say an empty list, not null")
	}
	// Exact stock must never leak for a healthy variant.
	if !strings.Contains(get(t, "/v1/products/beta").Body.String(), `"left":null`) {
		t.Error("beta should have left null")
	}
}

func TestProductNotFound(t *testing.T) {
	for _, slug := range []string{"does-not-exist", "Bad_Slug", strings.Repeat("a", 121)} {
		rec := get(t, "/v1/products/"+slug)
		if rec.Code != 404 || !strings.Contains(rec.Body.String(), `"PRODUCT_NOT_FOUND"`) {
			t.Errorf("%s: status %d body %s", slug, rec.Code, rec.Body)
		}
	}
}

func TestTrendingRail(t *testing.T) {
	rec := get(t, "/v1/trending")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var got Trending
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if !got.Enabled || got.Heading != "On the rail" || len(got.Items) != 1 {
		t.Fatalf("rail: %+v", got)
	}
	b := got.Items[0]
	if b.Slug != "beta" || b.PricePaise != 60000 || len(b.Sizes) != 1 || b.Sizes[0] != "M" || b.Image == nil {
		t.Fatalf("item: %+v", b)
	}
}

func TestTrendingClothingRail(t *testing.T) {
	var got Trending
	rec := get(t, "/v1/trending")
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Style != "hanging" || len(got.Items) != 1 || got.Items[0].Slug != "beta" || got.Items[0].Rail != nil {
		t.Fatalf("the hanging rail shows the starred pieces without cut-outs: %+v", got)
	}
	fakeRailStyle = "clothing"
	t.Cleanup(func() { fakeRailStyle = "hanging" })
	rec = get(t, "/v1/trending")
	got = Trending{}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if got.Style != "clothing" || len(got.Items) != 2 || got.Items[0].Slug != "gamma" || got.Items[1].Slug != "beta" {
		t.Fatalf("the clothing rail shows its own products in its own order: %s", rec.Body)
	}
	g, b := got.Items[0].Rail, got.Items[1].Rail
	if g == nil || g.Hang != "hanger" || g.Front == nil || g.Back == nil || g.Side != nil || !strings.Contains(g.Front.Sources[0].Src, "media/r/orig/640.webp") {
		t.Fatalf("gamma hangs as its cut-outs on a hanger: %+v", g)
	}
	if g.Model == nil || !strings.HasSuffix(g.Model.URL, "/models/01a1cf29-1747-7000-8000-000000000003/0123456789abcdef.glb") || g.Model.Credit != "3D model by Ann, CC BY 4.0" {
		t.Fatalf("gamma hangs as its 3D model, with its credit: %+v", g.Model)
	}
	if b == nil || b.Hang != "strap" || b.Front != nil || b.Model != nil {
		t.Fatalf("beta hangs as its photo in a frame, on a strap: %+v", b)
	}
}

func TestLooks(t *testing.T) {
	rec := get(t, "/v1/looks")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != cacheControl {
		t.Errorf("cache-control %q", cc)
	}
	var got LooksResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	// Look 2 has no live piece and look 3 no usable photo, so only looks 1 and 4 remain, in order.
	if len(got.Looks) != 2 || got.Looks[0].ID != uidText(0xa1) || got.Looks[1].ID != uidText(0xa4) {
		t.Fatalf("looks: %+v", got.Looks)
	}
	l := got.Looks[0]
	if l.Title != "Desert dusk" || l.Image.Width != 640 || l.Image.Alt != "Model wearing the look" || len(l.Pieces) != 2 {
		t.Fatalf("look 1: %+v", l)
	}
	if p := l.Pieces[1]; p.Slug != "beta" || p.Name != "Beta" || p.PricePaise != 60000 || p.MRPPaise == nil || p.Image == nil || p.X != 0.85 || p.Y != 0.2 {
		t.Errorf("piece: %+v", p)
	}
	// A pin outside the photo is held on its edge.
	if p := got.Looks[1].Pieces[0]; p.X != 1 || p.Y != 0 || got.Looks[1].Title != "" {
		t.Errorf("clamped pin: %+v", p)
	}
	for _, key := range []string{`"id"`, `"title"`, `"image"`, `"pieces"`, `"price_paise"`, `"mrp_paise"`, `"x"`, `"y"`} {
		if !strings.Contains(rec.Body.String(), key) {
			t.Errorf("response lacks %s", key)
		}
	}
}

func TestLooksEmptyIsAListNotNull(t *testing.T) {
	svc := NewService(emptyLooksStore{fakeStore{}}, "https://cdn.test")
	res, err := svc.Looks(context.Background(), SideAll)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(res)
	if string(b) != `{"looks":[]}` {
		t.Errorf("got %s", b)
	}
}

func TestBuildLooksTable(t *testing.T) {
	svc := NewService(fakeStore{}, "https://cdn.test")
	noBase := NewService(fakeStore{}, "")
	one := func(pieces string) []dbq.CatalogPublicLooksV2 {
		r := fakeLooks()[0]
		r.Pieces = []byte(pieces)
		return []dbq.CatalogPublicLooksV2{r}
	}
	tests := []struct {
		name string
		svc  *Service
		rows []dbq.CatalogPublicLooksV2
		want int // looks kept
	}{
		{"no rows", svc, nil, 0},
		{"live piece", svc, one("[" + pin(1, "0.1", "0.2") + "]"), 1},
		{"only a product that is not live", svc, one("[" + pin(7, "0.1", "0.2") + "]"), 0},
		{"empty pieces", svc, one("[]"), 0},
		{"broken pieces", svc, one("not json"), 0},
		{"bad product id", svc, one(`[{"product_id":"nope","x":0.1,"y":0.1}]`), 0},
		{"no public media base", noBase, one("[" + pin(1, "0.1", "0.2") + "]"), 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.svc.buildLooks(context.Background(), tt.rows, SideAll)
			if err != nil {
				t.Fatal(err)
			}
			if got == nil || len(got) != tt.want {
				t.Errorf("kept %d looks (nil=%v), want %d", len(got), got == nil, tt.want)
			}
		})
	}
}

// emptyLooksStore has no looks at all.
type emptyLooksStore struct{ fakeStore }

func (emptyLooksStore) ListLooks(context.Context, string) ([]dbq.CatalogPublicLooksV2, error) {
	return nil, nil
}

func TestClamp01(t *testing.T) {
	for _, tt := range []struct{ in, want float64 }{{-0.5, 0}, {0, 0}, {0.42, 0.42}, {1, 1}, {7, 1}} {
		if got := clamp01(tt.in); got != tt.want {
			t.Errorf("clamp01(%v) = %v, want %v", tt.in, got, tt.want)
		}
	}
}

// A change notice tagged "looks" clears both the lookbook and the product pages that show looks.
func TestLooksTagClearsLookbookAndProductPages(t *testing.T) {
	cache := readcache.New(true, nil)
	svc := NewService(fakeStore{}, "https://cdn.test").WithCache(cache)
	ctx := context.Background()
	if _, err := svc.Looks(ctx, SideAll); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Get(ctx, "alpha"); err != nil {
		t.Fatal(err)
	}
	if _, ok := cache.Get(readcache.LooksKey); !ok {
		t.Fatal("the lookbook should be cached")
	}
	if n := cache.PurgeTags([]string{readcache.LooksTag}); n != 2 {
		t.Errorf("purged %d entries, want 2 (lookbook and alpha)", n)
	}
}

// A change to any piece ("products") clears a product page that shows Wear it with (U4), and only those.
func TestProductsTagClearsPagesWithPairs(t *testing.T) {
	cache := readcache.New(true, nil)
	svc := NewService(fakeStore{}, "https://cdn.test").WithCache(cache)
	ctx := context.Background()
	for _, slug := range []string{"alpha", "gamma"} {
		if _, err := svc.Get(ctx, slug); err != nil {
			t.Fatal(err)
		}
	}
	if n := cache.PurgeTags([]string{readcache.ProductListTag}); n != 1 {
		t.Errorf("purged %d entries, want 1 (alpha, which has picks)", n)
	}
	if _, ok := cache.Get(readcache.ProductKey("gamma")); !ok {
		t.Error("gamma has no picks and should stay cached")
	}
}

// Recently viewed (U3): the cards come back in the order asked, a piece the store no longer shows is left out, and
// an odd list is refused.
func TestProductsBySlugs(t *testing.T) {
	rec := get(t, "/v1/products?slugs=gamma,gone,alpha,gamma")
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var res ListResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, c := range res.Products {
		got = append(got, c.Slug)
	}
	if strings.Join(got, ",") != "gamma,alpha" || res.Products[1].Image == nil {
		t.Fatalf("got %v", res.Products)
	}
	for _, q := range []string{"", "alpha,,beta", "Alpha", strings.Repeat("a,", MaxSlugs) + "a"} {
		if rec := get(t, "/v1/products?slugs="+q); rec.Code != http.StatusBadRequest {
			t.Errorf("slugs=%q: status %d", q, rec.Code)
		}
	}
}
