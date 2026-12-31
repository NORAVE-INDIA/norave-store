package catalog

import (
	"context"
	"encoding/json"
	"net/url"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

func madeFor(of map[pgtype.UUID]string) []dbq.CatalogPublicProductAudienceV1 {
	var out []dbq.CatalogPublicProductAudienceV1
	for id, who := range of {
		out = append(out, dbq.CatalogPublicProductAudienceV1{ID: id, MadeFor: sp(who)})
	}
	return out
}

func (fakeStore) ListProductAudiences(context.Context) ([]dbq.CatalogPublicProductAudienceV1, error) {
	return madeFor(map[pgtype.UUID]string{uid(1): "men", uid(2): "women", uid(3): "everyone"}), nil
}

// The shelf: the chelsea boot is hers, the hat is everyone's, the rest is his.
func (shelfStore) ListProductAudiences(context.Context) ([]dbq.CatalogPublicProductAudienceV1, error) {
	return madeFor(map[pgtype.UUID]string{chelsea: "women", feltHat: "everyone", cowboy: "men", rodeo: "men", belt: "men"}), nil
}

func TestParseSide(t *testing.T) {
	for in, want := range map[string]Side{"": SideAll, "for=men": SideMen, "for=women": SideWomen, "for=WOMEN": SideAll, "for=kids": SideAll} {
		v, _ := url.ParseQuery(in)
		if got := ParseSide(v); got != want {
			t.Errorf("%q is %q, want %q", in, got, want)
		}
	}
}

// Each side of the shop shows its own pieces and everyone's, says what waits on the other side, and offers only the
// filters its own pieces have. With no side the shop is the whole store, as before her side existed.
func TestShopBySide(t *testing.T) {
	svc := NewService(shelfStore{}, "https://cdn.test")
	page := func(query string) CollectionPage {
		t.Helper()
		v, _ := url.ParseQuery(query)
		q, bad := ParseCollectionQuery(v)
		if len(bad) > 0 {
			t.Fatalf("%q: %v", query, bad)
		}
		p, err := svc.Shop(context.Background(), q)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	for _, c := range []struct {
		query string
		want  []string
		other int
	}{
		{"", []string{"chelsea-boot", "cowboy-boot", "leather-belt", "felt-hat", "rodeo-boot"}, 0},
		{"for=kids", []string{"chelsea-boot", "cowboy-boot", "leather-belt", "felt-hat", "rodeo-boot"}, 0},
		{"for=men", []string{"cowboy-boot", "leather-belt", "felt-hat", "rodeo-boot"}, 1},
		{"for=women", []string{"chelsea-boot", "felt-hat"}, 3},
		{"for=women&size=32", []string{}, 1},
		{"for=women&colour=Black", []string{"chelsea-boot", "felt-hat"}, 1},
	} {
		p := page(c.query)
		if got := cardSlugs(p.Products); !slices.Equal(got, c.want) || p.Total != len(c.want) || p.OtherSide != c.other {
			t.Errorf("%q: %v, total %d, %d across; want %v and %d", c.query, got, p.Total, p.OtherSide, c.want, c.other)
		}
	}
	if p := page("for=women"); !slices.Equal(p.Sizes, []string{"UK 8", "UK 9", "M", "L"}) || p.PriceMinPaise != 300000 || p.Collection.CanJoin {
		t.Errorf("her filters: %v from %d, can join %v", p.Sizes, p.PriceMinPaise, p.Collection.CanJoin)
	}
	// A page asked for by its cursor stays on its side.
	first := page("for=men&limit=2")
	next := page("for=men&limit=2&cursor=" + first.NextCursor)
	if got := cardSlugs(next.Products); !slices.Equal(got, []string{"felt-hat", "rodeo-boot"}) {
		t.Errorf("second page of his shop: %v", got)
	}
}

// Her side of a collection opens with her own pieces, then everyone's; his keeps the owner's order.
func TestHerPiecesComeFirst(t *testing.T) {
	d := &collectionData{}
	for i, who := range []string{"everyone", "women", "men", "women"} {
		d.items = append(d.items, item{card: Card{Slug: who + string(rune('a'+i))}, id: string(rune('a' + i)), pos: i, facts: []variantFact{{}}, madeFor: who})
	}
	order := func(s Side, limit int, cursor string) ([]string, string) {
		t.Helper()
		p, err := d.page(CollectionQuery{Sort: SortFeatured, Limit: limit, For: s, Cursor: cursor})
		if err != nil {
			t.Fatal(err)
		}
		return cardSlugs(p.Products), p.NextCursor
	}
	if got, _ := order(SideWomen, 9, ""); !slices.Equal(got, []string{"womenb", "womend", "everyonea"}) {
		t.Errorf("her order: %v", got)
	}
	if got, _ := order(SideMen, 9, ""); !slices.Equal(got, []string{"everyonea", "menc"}) {
		t.Errorf("his order: %v", got)
	}
	_, next := order(SideWomen, 1, "")
	if got, _ := order(SideWomen, 9, next); !slices.Equal(got, []string{"womend", "everyonea"}) {
		t.Errorf("her second page: %v", got)
	}
	if d.items[1].pos != 1 {
		t.Error("the shared list was changed")
	}
}

func TestSearchBySide(t *testing.T) {
	svc := NewService(shelfStore{}, "https://cdn.test")
	for _, c := range []struct {
		name, q     string
		side        Side
		want, other []string
		total       int
		waiting     int
		answersFor  Side
	}{
		{"the whole store", "boot", SideAll, []string{"chelsea-boot", "cowboy-boot", "rodeo-boot"}, []string{}, 3, 0, SideAll},
		{"her boots, his counted", "boot", SideWomen, []string{"chelsea-boot"}, []string{}, 1, 2, SideWomen},
		{"nothing of hers: his are shown", "belt", SideWomen, []string{}, []string{"leather-belt"}, 0, 1, SideWomen},
		{"everyone's piece on both", "hat", SideMen, []string{"felt-hat"}, []string{}, 1, 0, SideMen},
		{"the words name the other side", "women's boot", SideMen, []string{"chelsea-boot"}, []string{}, 1, 2, SideWomen},
		{"one word for her", "girl boot", SideMen, []string{"chelsea-boot"}, []string{}, 1, 2, SideWomen},
		{"cow boy is no side", "cow boy boot", SideWomen, []string{}, []string{"cowboy-boot"}, 0, 1, SideWomen},
		{"both named: where the shopper is", "men women boot", SideWomen, []string{"chelsea-boot"}, []string{}, 1, 2, SideWomen},
		{"the words change nothing before her side opens", "women's boot", SideAll, []string{"chelsea-boot", "cowboy-boot", "rodeo-boot"}, []string{}, 3, 0, SideAll},
	} {
		t.Run(c.name, func(t *testing.T) {
			ask := svc.Search
			if LongSearch(c.q) {
				ask = func(ctx context.Context, q string, side Side, limit int, offers, sent bool) (SearchResponse, error) {
					return svc.Find(ctx, q, side, limit, offers, false, nil)
				}
			}
			r, err := ask(context.Background(), c.q, c.side, 8, false, false)
			if err != nil {
				t.Fatal(err)
			}
			if got := cardSlugs(r.Products); !slices.Equal(got, c.want) || r.Total != c.total {
				t.Errorf("found %v of %d, want %v of %d", got, r.Total, c.want, c.total)
			}
			if got := cardSlugs(r.OtherProducts); !slices.Equal(got, c.other) || r.OtherSide != c.waiting || r.For != c.answersFor {
				t.Errorf("across: %v of %d for %q, want %v of %d for %q", got, r.OtherSide, r.For, c.other, c.waiting, c.answersFor)
			}
		})
	}
}

// sidesStore has a rail and looks of each side, and collections that count what each side shows.
type sidesStore struct{ fakeStore }

func (sidesStore) ListTrendingIDs(_ context.Context, side string) ([]pgtype.UUID, error) {
	if side == "women" {
		return []pgtype.UUID{uid(3), uid(1), uid(2)}, nil // alpha was hers and is now his
	}
	return []pgtype.UUID{uid(2), uid(1)}, nil
}

func (sidesStore) ListLooks(_ context.Context, side string) ([]dbq.CatalogPublicLooksV2, error) {
	runway, scene := fakeLooks()[0], fakeLooks()[0]
	runway.Side, runway.Kind = sp("both"), sp("cut_out")
	scene.ID, scene.Side, scene.Kind, scene.Line, scene.FocusX, scene.FocusY = uid(0xb1), sp(side), sp("scene"), sp("A line"), ip(40), ip(120)
	scene.Shots = []byte(`[{"product_id":"` + uidText(2) + `","focus_x":10,"focus_y":20,"alt_text":"The hat","width":800,"height":1000,"variants":` + lookPhoto + `},
		{"product_id":"` + uidText(1) + `","focus_x":50,"focus_y":50,"alt_text":"His belt","width":800,"height":1000,"variants":` + lookPhoto + `},
		{"product_id":null,"focus_x":50,"focus_y":50,"alt_text":"No size","width":0,"height":0,"variants":[]}]`)
	return []dbq.CatalogPublicLooksV2{runway, scene}, nil
}

func (sidesStore) CountCollectionProducts(_ context.Context, hidden string) ([]dbq.CountCollectionProductsRow, error) {
	if hidden == "men" {
		return []dbq.CountCollectionProductsRow{{CollectionID: westernID, Products: 1, FirstProduct: uid(2)}}, nil
	}
	return []dbq.CountCollectionProductsRow{{CollectionID: westernID, Products: 2, FirstProduct: uid(1)}}, nil
}

func TestRailLooksAndCollectionsBySide(t *testing.T) {
	cache := readcache.New(true, nil)
	svc := NewService(sidesStore{}, "https://cdn.test").WithCache(cache)
	ctx := context.Background()
	rail := func(side Side) []string {
		t.Helper()
		r, err := svc.Trending(ctx, side)
		if err != nil {
			t.Fatal(err)
		}
		out := []string{}
		for _, it := range r.Items {
			out = append(out, it.Slug)
		}
		return out
	}
	for side, want := range map[Side][]string{SideAll: {"beta", "alpha"}, SideMen: {"alpha"}, SideWomen: {"gamma", "beta"}} {
		if got := rail(side); !slices.Equal(got, want) {
			t.Errorf("rail for %q: %v, want %v", side, got, want)
		}
	}

	hers, err := svc.Looks(ctx, SideWomen)
	if err != nil {
		t.Fatal(err)
	}
	if len(hers.Looks) != 2 {
		t.Fatalf("her looks: %d, want the one for both and the scene", len(hers.Looks))
	}
	scene := hers.Looks[1]
	if scene.Line != "A line" || scene.Focus != "40% 100%" || len(scene.Pieces) != 1 || scene.Pieces[0].Slug != "beta" {
		t.Errorf("the scene lost something, or kept a piece of his: %+v", scene)
	}
	if len(scene.Shots) != 2 || scene.Shots[0].Focus != "10% 20%" || scene.Shots[0].Piece == nil || scene.Shots[0].Piece.Slug != "beta" || scene.Shots[1].Piece != nil {
		t.Errorf("closer photos: %+v", scene.Shots)
	}
	his, err := svc.Looks(ctx, SideMen)
	if err != nil {
		t.Fatal(err)
	}
	if len(his.Looks) != 2 || his.Looks[1].Kind != "scene" || len(his.Looks[1].Pieces) != 1 || his.Looks[1].Pieces[0].Slug != "alpha" {
		t.Errorf("his looks: %+v, want the cut-out and the scene with his own piece", his.Looks)
	}
	runway, err := svc.Looks(ctx, SideAll)
	if err != nil {
		t.Fatal(err)
	}
	if len(runway.Looks) != 1 || runway.Looks[0].Kind != "cut_out" {
		t.Fatalf("the runway takes only cut-outs: %+v", runway.Looks)
	}
	if b, _ := json.Marshal(runway.Looks[0].Shots); string(b) != "[]" {
		t.Errorf("shots are %s, want an empty list", b)
	}

	list, err := svc.Collections(ctx, SideWomen)
	if err != nil {
		t.Fatal(err)
	}
	all, _ := svc.Collections(ctx, SideAll)
	if w := list.Collections[0]; w.Count != 1 || w.Cover == nil || w.Cover.Alt != "alt" {
		t.Errorf("her Western: %+v, want one piece and its photo", w)
	}
	if a := all.Collections[0]; a.Count != 2 || a.Cover == nil || a.Cover.Alt != "Hats" {
		t.Errorf("the whole Western: %+v, want both pieces and the team's cover", a)
	}

	// One change clears every side.
	if n := cache.PurgeTags([]string{"trending"}); n != 3 {
		t.Errorf("a star cleared %d rails, want the 3 kept", n)
	}
}
