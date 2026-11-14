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
			}
			return row, nil
		}
	}
	return dbq.GetCatalogProductBySlugRow{}, pgx.ErrNoRows
}

func (fakeStore) ListCatalogVariants(context.Context, []pgtype.UUID) ([]dbq.CatalogPublicVariantsV2, error) {
	v := func(pid pgtype.UUID, avail int32, price int64) dbq.CatalogPublicVariantsV2 {
		p := price
		m := price + 10000
		return dbq.CatalogPublicVariantsV2{ID: uid(9), ProductID: pid, Sku: sp("S"), Size: sp("M"), PricePaise: &p, MrpPaise: &m, Available: &avail, LowStockThreshold: ip(3)}
	}
	return []dbq.CatalogPublicVariantsV2{v(uid(1), 2, 50000), v(uid(2), 40, 60000), v(uid(3), 0, 70000)}, nil
}

func (fakeStore) ListCatalogImages(context.Context, []pgtype.UUID) ([]dbq.ListCatalogImagesRow, error) {
	img := func(pid pgtype.UUID, pos int32) dbq.ListCatalogImagesRow {
		return dbq.ListCatalogImagesRow{ProductID: pid, Position: ip(pos), AltText: sp("alt"), Width: ip(100), Height: ip(125),
			Variants: []byte(`[{"ratio":"4x5","width":640,"height":800,"key":"media/x/4x5/640.webp"}]`)}
	}
	return []dbq.ListCatalogImagesRow{img(uid(1), 0), img(uid(1), 1), img(uid(2), 0)}, nil
}

// Alpha has a lookbook of two looks; the second look wears Beta.
func (fakeStore) ListCatalogLooks(_ context.Context, ids []pgtype.UUID) ([]dbq.ListCatalogLooksRow, error) {
	look := func(pos int32, pieces []pgtype.UUID) dbq.ListCatalogLooksRow {
		return dbq.ListCatalogLooksRow{ProductID: uid(1), Position: ip(pos), AltText: sp("Model in the hat"), Width: ip(1600), Height: ip(2400),
			Variants: []byte(`[{"ratio":"orig","width":640,"height":960,"key":"media/l/orig/640.webp"},{"ratio":"4x5","width":640,"height":800,"key":"media/l/4x5/640.webp"}]`), PieceProductIds: pieces}
	}
	for _, id := range ids {
		if id == uid(1) {
			return []dbq.ListCatalogLooksRow{look(0, nil), look(1, []pgtype.UUID{uid(2)})}, nil
		}
	}
	return []dbq.ListCatalogLooksRow{}, nil
}

func (fakeStore) ListCatalogProductsByIDs(_ context.Context, ids []pgtype.UUID) ([]dbq.ListCatalogProductsByIDsRow, error) {
	var out []dbq.ListCatalogProductsByIDsRow
	for _, id := range ids {
		if id == uid(2) {
			out = append(out, dbq.ListCatalogProductsByIDsRow{ID: uid(2), Slug: sp("beta"), Name: sp("Beta")})
		}
		if id == uid(3) {
			out = append(out, dbq.ListCatalogProductsByIDsRow{ID: uid(3), Slug: sp("gamma"), Name: sp("Gamma")})
		}
	}
	return out, nil
}

// The rail is on with Beta and a product the store no longer shows (not returned by id), in that order.
// fakeRailStyle is the style the fake rail is saved with; a test may change it and put it back.
var fakeRailStyle = "hanging"

func (fakeStore) GetTrendingRail(context.Context) (dbq.ContentPublicTrendingRailV2, error) {
	on := true
	return dbq.ContentPublicTrendingRailV2{Enabled: &on, Eyebrow: sp("Trending"), Heading: sp("On the rail"), Style: sp(fakeRailStyle)}, nil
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

func (fakeStore) ListTrendingIDs(context.Context) ([]pgtype.UUID, error) {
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
	if p.Images[0].Sources[0].Src != "https://cdn.test/media/x/4x5/640.webp" {
		t.Errorf("src %s", p.Images[0].Sources[0].Src)
	}
	// The lookbook: looks use the original cut-out shape, pieces carry name, price and first photo.
	if len(p.Lookbook) != 2 || p.Lookbook[0].Image.Sources[0].Src != "https://cdn.test/media/l/orig/640.webp" || p.Lookbook[0].Image.Height != 960 {
		t.Errorf("lookbook: %+v", p.Lookbook)
	}
	if len(p.Lookbook[0].Pieces) != 0 || len(p.Lookbook[1].Pieces) != 1 || p.Lookbook[1].Pieces[0].Slug != "beta" || p.Lookbook[1].Pieces[0].PricePaise != 60000 || p.Lookbook[1].Pieces[0].Image == nil {
		t.Errorf("pieces: %+v", p.Lookbook[1].Pieces)
	}
	if !strings.Contains(get(t, "/v1/products/beta").Body.String(), `"lookbook":[]`) {
		t.Error("a product without a lookbook must say an empty list, not null")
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
