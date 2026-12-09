package checkout

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
	"time"
)

// testPhoto is a real JPEG of the given size, base64 as the page sends it.
func testPhoto(t *testing.T, w, h int) string {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, w, h)), nil); err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(b.Bytes())
}

func TestReturnUntilIsTheEndOfTheSeventhDayIST(t *testing.T) {
	// Delivered at 11:30 PM IST on 1 Dec: requests close at the start of 9 Dec IST.
	delivered := time.Date(2026, 12, 1, 18, 0, 0, 0, time.UTC)
	want := time.Date(2026, 12, 9, 0, 0, 0, 0, ist)
	if got := returnUntil(delivered); !got.Equal(want) {
		t.Fatalf("until %v, want %v", got, want)
	}
	// Delivered just after midnight IST counts from that day.
	if got := returnUntil(time.Date(2026, 11, 30, 18, 31, 0, 0, time.UTC)); !got.Equal(want) {
		t.Fatalf("until %v, want %v", got, want)
	}
}

func TestReturnPhotoTakesOnlyARealJPEG(t *testing.T) {
	var p bytes.Buffer
	_ = png.Encode(&p, image.NewRGBA(image.Rect(0, 0, 100, 100)))
	cases := map[string]struct {
		in string
		ok bool
	}{
		"a JPEG":           {testPhoto(t, 200, 150), true},
		"too small":        {testPhoto(t, 32, 32), false},
		"too large a side": {testPhoto(t, 2100, 80), false},
		"a PNG":            {base64.StdEncoding.EncodeToString(p.Bytes()), false},
		"not base64":       {"%%%", false},
		"cut short":        {testPhoto(t, 200, 150)[:400], false},
	}
	for name, c := range cases {
		if _, ok := returnPhoto(c.in); ok != c.ok {
			t.Errorf("%s: ok %v, want %v", name, ok, c.ok)
		}
	}
}

func TestCheckAsk(t *testing.T) {
	const a, b, c = "0190a5c4-0000-7000-8000-00000000000a", "0190a5c4-0000-7000-8000-00000000000b", "0190a5c4-0000-7000-8000-00000000000c"
	photo := testPhoto(t, 200, 150)
	cases := map[string]struct {
		req  ReturnAsk
		want error
	}{
		"another size":                    {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "size", NewVariantID: b}}}, nil},
		"damaged with a photo":            {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "damaged"}}, Photos: []string{photo}}, nil},
		"damaged without a photo":         {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "wrong"}}}, ErrPhotosNeeded},
		"a photo that is not one":         {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "damaged"}}, Photos: []string{"aGVsbG8="}}, ErrBadPhoto},
		"five photos":                     {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "damaged"}}, Photos: []string{photo, photo, photo, photo, photo}}, ErrBadRequest},
		"no pieces":                       {ReturnAsk{}, ErrBadRequest},
		"a piece twice":                   {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "size", NewVariantID: b}, {VariantID: a, Quantity: 1, Reason: "size", NewVariantID: c}}}, ErrBadRequest},
		"one size asked for twice":        {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "size", NewVariantID: c}, {VariantID: b, Quantity: 1, Reason: "size", NewVariantID: c}}}, ErrBadRequest},
		"another size with no size":       {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "size"}}}, ErrBadRequest},
		"a size on a damaged piece":       {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "damaged", NewVariantID: b}}, Photos: []string{photo}}, ErrBadRequest},
		"the same size":                   {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "size", NewVariantID: a}}}, ErrBadRequest},
		"an unknown reason":               {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "changed_mind"}}}, ErrBadRequest},
		"none of a piece":                 {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 0, Reason: "size", NewVariantID: b}}}, ErrBadRequest},
		"a line that is not an id":        {ReturnAsk{Lines: []ReturnAskLine{{VariantID: "x", Quantity: 1, Reason: "size", NewVariantID: b}}}, ErrBadRequest},
		"a damaged and a size, one photo": {ReturnAsk{Lines: []ReturnAskLine{{VariantID: a, Quantity: 1, Reason: "damaged"}, {VariantID: b, Quantity: 1, Reason: "size", NewVariantID: c}}, Photos: []string{photo}}, nil},
	}
	for name, c := range cases {
		_, _, err := checkAsk(c.req)
		if !errors.Is(err, c.want) || (c.want == nil && err != nil) {
			t.Errorf("%s: %v, want %v", name, err, c.want)
		}
	}
}
