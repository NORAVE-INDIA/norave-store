package catalog

import (
	"strings"
	"testing"
	"time"
)

func p64(n int64) *int64 { return &n }

func TestValidSlug(t *testing.T) {
	cases := map[string]bool{
		"brown-cowboy-hat": true, "a1": true, "": false, "Upper": false,
		"has space": false, "under_score": false, "../etc": false, strings.Repeat("a", 120): true, strings.Repeat("a", 121): false,
	}
	for in, want := range cases {
		if got := ValidSlug(in); got != want {
			t.Errorf("ValidSlug(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestVariantStock(t *testing.T) {
	cases := []struct {
		avail, threshold int
		want             string
	}{
		{0, 3, SoldOut}, {-2, 3, SoldOut}, {1, 3, Low}, {3, 3, Low}, {4, 3, InStock}, {5, 0, InStock},
	}
	for _, c := range cases {
		if got := variantStock(c.avail, c.threshold); got != c.want {
			t.Errorf("variantStock(%d,%d) = %s, want %s", c.avail, c.threshold, got, c.want)
		}
	}
}

func TestProductStock(t *testing.T) {
	v := func(s ...string) []Variant {
		out := make([]Variant, len(s))
		for i, x := range s {
			out[i].Stock = x
		}
		return out
	}
	cases := []struct {
		name string
		in   []Variant
		want string
	}{
		{"none", nil, SoldOut},
		{"all sold out", v(SoldOut, SoldOut), SoldOut},
		{"one low", v(InStock, Low), Low},
		{"low and sold out", v(SoldOut, Low), Low},
		{"sold out and fine", v(SoldOut, InStock), InStock},
		{"fine", v(InStock, InStock), InStock},
	}
	for _, c := range cases {
		if got := productStock(c.in); got != c.want {
			t.Errorf("%s: got %s, want %s", c.name, got, c.want)
		}
	}
}

func TestStartingPrice(t *testing.T) {
	cases := []struct {
		name      string
		in        []Variant
		wantPrice int64
		wantMRP   *int64
	}{
		{"single no mrp", []Variant{{PricePaise: 49900}}, 49900, nil},
		{"mrp higher", []Variant{{PricePaise: 49900, MRPPaise: p64(69900)}}, 49900, p64(69900)},
		{"mrp equal ignored", []Variant{{PricePaise: 49900, MRPPaise: p64(49900)}}, 49900, nil},
		{"lowest wins", []Variant{{PricePaise: 80000, MRPPaise: p64(99900)}, {PricePaise: 60000, MRPPaise: p64(70000)}}, 60000, p64(70000)},
		{"mrp of dearer variant not used", []Variant{{PricePaise: 80000, MRPPaise: p64(99900)}, {PricePaise: 60000}}, 60000, nil},
	}
	for _, c := range cases {
		price, mrp := startingPrice(c.in)
		if price != c.wantPrice || (mrp == nil) != (c.wantMRP == nil) || (mrp != nil && *mrp != *c.wantMRP) {
			t.Errorf("%s: got %d %v, want %d %v", c.name, price, mrp, c.wantPrice, c.wantMRP)
		}
	}
}

func TestOfferEnd(t *testing.T) {
	soon := time.Date(2026, 12, 24, 18, 30, 0, 0, time.UTC)
	later := soon.Add(48 * time.Hour)
	cases := []struct {
		name string
		in   []Variant
		want *time.Time
	}{
		{"no offer", []Variant{{PricePaise: 49900, MRPPaise: p64(69900)}}, nil},
		{"the offer on the price shown", []Variant{{PricePaise: 49900, MRPPaise: p64(69900), OfferEndsAt: &soon}}, &soon},
		{"a dearer size's offer is not the card's", []Variant{{PricePaise: 80000, MRPPaise: p64(99900), OfferEndsAt: &soon}, {PricePaise: 60000}}, nil},
		{"the earliest end of the sizes at the price", []Variant{
			{PricePaise: 60000, MRPPaise: p64(70000), OfferEndsAt: &later}, {PricePaise: 60000, MRPPaise: p64(70000), OfferEndsAt: &soon}}, &soon},
		{"no deadline when a size at the price is not on sale", []Variant{
			{PricePaise: 60000, MRPPaise: p64(70000), OfferEndsAt: &soon}, {PricePaise: 60000}}, nil},
	}
	for _, c := range cases {
		got := offerEnd(c.in)
		if (got == nil) != (c.want == nil) || (got != nil && !got.Equal(*c.want)) {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}

func TestBuildImage(t *testing.T) {
	sizes := `[
	 {"ratio":"orig","width":2000,"height":2500,"key":"media/a/v1/orig/2000.webp","bytes":1},
	 {"ratio":"4x5","width":1280,"height":1600,"key":"media/a/v1/4x5/1280.webp","bytes":1},
	 {"ratio":"4x5","width":640,"height":800,"key":"media/a/v1/4x5/640.webp","bytes":1},
	 {"ratio":"1x1","width":640,"height":640,"key":"media/a/v1/1x1/640.webp","bytes":1}]`
	img := buildImage("https://cdn.example.com/", "Hat", 2000, 2500, []byte(sizes))
	if img == nil || len(img.Sources) != 2 {
		t.Fatalf("want 2 sources, got %+v", img)
	}
	if img.Sources[0].Width != 640 || img.Sources[1].Width != 1280 {
		t.Errorf("not ascending: %+v", img.Sources)
	}
	if img.Sources[0].Src != "https://cdn.example.com/media/a/v1/4x5/640.webp" {
		t.Errorf("bad url %s", img.Sources[0].Src)
	}
	if img.Width != 1280 || img.Height != 1600 || img.Alt != "Hat" {
		t.Errorf("bad dims/alt: %+v", img)
	}

	orig := buildImage("https://cdn.example.com", "", 2000, 2500, []byte(`[{"ratio":"orig","width":2000,"height":2500,"key":"k/o.webp"}]`))
	if orig == nil || orig.Sources[0].Src != "https://cdn.example.com/k/o.webp" {
		t.Errorf("orig fallback failed: %+v", orig)
	}
	for _, bad := range []string{``, `null`, `[]`, `{"x":1}`, `[{"ratio":"1x1","width":1,"height":1,"key":"k"}]`} {
		if got := buildImage("https://x", "", 1, 1, []byte(bad)); got != nil {
			t.Errorf("buildImage(%q) = %+v, want nil", bad, got)
		}
	}
}

func TestCursorRoundTrip(t *testing.T) {
	id := "11111111-2222-3333-4444-555555555555"
	n, i, err := decodeCursor(encodeCursor("Brown Hat", id))
	if err != nil || n != "Brown Hat" || i != id {
		t.Fatalf("round trip: %q %q %v", n, i, err)
	}
	for _, bad := range []string{"!!!", "e30", "bm90anNvbg", encodeCursor("", id), encodeCursor("x", "")} {
		if _, _, err := decodeCursor(bad); err == nil {
			t.Errorf("decodeCursor(%q) should fail", bad)
		}
	}
}

func TestSellStateKeepsKnownStates(t *testing.T) {
	cases := map[string]string{"notify": SellNotify, "preorder": SellPreorder, "ready": SellReady, "": SellNotify, "sale": SellNotify}
	for in, want := range cases {
		if got := sellState(in); got != want {
			t.Errorf("sellState(%q) = %q, want %q", in, got, want)
		}
	}
}
