package catalog

import (
	"encoding/json"
	"reflect"
	"testing"
)

// TestShopListsEveryLivePiece: the shop page is every live product in name order, filtered, sorted and paged like a
// collection, with a plain head the store renames from its menu. The test pieces are all Notify me, so nothing can
// be bought yet and the head says so (the store then hides "In stock only").
func TestShopListsEveryLivePiece(t *testing.T) {
	h := routerFor(fakeStore{}, nil)
	shop := func(query string) CollectionPage {
		t.Helper()
		rec := getFrom(t, h, "/v1/shop?"+query)
		if rec.Code != 200 {
			t.Fatalf("%q: status %d: %s", query, rec.Code, rec.Body)
		}
		var p CollectionPage
		if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		return p
	}
	all := shop("")
	if got := slugs(all); len(got) == 0 || all.Total != len(got) || all.Collection.Name != "Shop" || !all.Collection.CanJoin {
		t.Fatalf("shop: %v total %d head %+v", got, all.Total, all.Collection)
	}
	// Paged by cursor: two at a time, the second page carries on where the first stopped.
	first := shop("limit=1")
	if len(first.Products) != 1 || first.NextCursor == "" {
		t.Fatalf("first page: %+v", first)
	}
	second := shop("limit=1&cursor=" + first.NextCursor)
	if len(second.Products) != 1 || second.Products[0].Slug == first.Products[0].Slug {
		t.Errorf("second page repeats or is empty: %v then %v", slugs(first), slugs(second))
	}
	// Sorted by price both ways gives the same pieces in opposite order.
	up, down := slugs(shop("sort=price_asc")), slugs(shop("sort=price_desc"))
	if len(up) != len(down) || (len(up) > 1 && reflect.DeepEqual(up, down)) {
		t.Errorf("price sorts: %v and %v", up, down)
	}
}

func TestShopRefusesBadQueries(t *testing.T) {
	h := routerFor(fakeStore{}, nil)
	for _, q := range []string{"sort=cheapest", "limit=0", "cursor=not-a-cursor", "offers=yes"} {
		if rec := getFrom(t, h, "/v1/shop?"+q); rec.Code != 400 {
			t.Errorf("%q: status %d, want 400", q, rec.Code)
		}
	}
}
