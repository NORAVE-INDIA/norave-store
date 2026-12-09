package checkout

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"strings"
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

// teamOnly is Records that only hears TeamReturn; any other call would panic on the nil interface.
type teamOnly struct {
	Records
	calls int
}

func (t *teamOnly) TeamReturn(context.Context, string, string, string, string, string) error {
	t.calls++
	return nil
}

// TestTeamReturnChecksWhatMissionControlSent (5b2): only a well formed order, request number, team member and step
// reach the database, and a refusal needs words the shopper can read, no longer than the column takes.
func TestTeamReturnChecksWhatMissionControlSent(t *testing.T) {
	const order, actor = "0193c2a4-1111-7000-8000-000000000001", "mc:0193c2a4-2222-7000-8000-000000000002"
	long := strings.Repeat("a", MaxRefuseReason+1)
	for _, c := range []struct {
		name, order, number, action, actor, reason string
		ok                                         bool
	}{
		{"approve", order, "R-1001", "approve", actor, "", true},
		{"approve ignores words", order, " r-1001 ", "approve", actor, "anything", true},
		{"refuse with words", order, "R-1001", "refuse", actor, "The photos show the piece was worn.", true},
		{"refuse at the limit", order, "R-1001", "refuse", actor, long[1:], true},
		{"refuse without words", order, "R-1001", "refuse", actor, "   ", false},
		{"refuse too long", order, "R-1001", "refuse", actor, long, false},
		{"arrived", order, "R-1001", "arrived", actor, "", true},
		{"arrived ignores words", order, "R-1001", "arrived", actor, "anything", true},
		{"unknown step", order, "R-1001", "settle", actor, "", false},
		{"bad order", "NRV-1001", "R-1001", "approve", actor, "", false},
		{"bad number", order, "1001", "approve", actor, "", false},
		{"not a team member", order, "R-1001", "approve", "shopper", "", false},
	} {
		rec := &teamOnly{}
		book := &Book{Service: &Service{}, Records: rec}
		err := book.TeamReturn(context.Background(), c.order, c.number, c.action, c.actor, c.reason)
		if c.ok != (err == nil) || c.ok != (rec.calls == 1) {
			t.Errorf("%s: err %v, database asked %d times", c.name, err, rec.calls)
		}
		if !c.ok && !errors.Is(err, ErrBadRequest) {
			t.Errorf("%s: want ErrBadRequest, got %v", c.name, err)
		}
	}
}

// pickupOnly is Records that only hears TeamReturnPickup and answers first as told.
type pickupOnly struct {
	Records
	first bool
	calls int
	got   ReturnPickup
}

func (p *pickupOnly) TeamReturnPickup(_ context.Context, _, _ string, rp ReturnPickup) (bool, error) {
	p.calls++
	p.got = rp
	return p.first, nil
}

// TestTeamReturnPickupChecksAndTells (5b3): only a well formed pickup reaches the database; the first booking emails
// the shopper, a repeat only tells the order page.
func TestTeamReturnPickupChecksAndTells(t *testing.T) {
	const order, actor = "0193c2a4-1111-7000-8000-000000000001", "mc:0193c2a4-2222-7000-8000-000000000002"
	ok := ReturnPickup{Courier: "Delhivery", Tracking: "1490811234567"}
	for _, c := range []struct {
		name, order, number, actor string
		p                          ReturnPickup
		want                       bool
	}{
		{"booked", order, "R-1001", actor, ok, true},
		{"spaces trimmed", order, " r-1001 ", actor, ReturnPickup{Courier: " Delhivery ", Tracking: " 1490811234567 "}, true},
		{"no courier", order, "R-1001", actor, ReturnPickup{Tracking: "1490811234567"}, false},
		{"courier too long", order, "R-1001", actor, ReturnPickup{Courier: strings.Repeat("a", 81), Tracking: "1490811234567"}, false},
		{"tracking too short", order, "R-1001", actor, ReturnPickup{Courier: "Delhivery", Tracking: "123"}, false},
		{"tracking with a space", order, "R-1001", actor, ReturnPickup{Courier: "Delhivery", Tracking: "1490 811"}, false},
		{"tracking with a slash", order, "R-1001", actor, ReturnPickup{Courier: "Delhivery", Tracking: "../1490811"}, false},
		{"bad order", "NRV-1001", "R-1001", actor, ok, false},
		{"bad number", order, "1001", actor, ok, false},
		{"not a team member", order, "R-1001", "shopper", ok, false},
	} {
		rec := &pickupOnly{}
		book := &Book{Service: &Service{}, Records: rec}
		err := book.TeamReturnPickup(context.Background(), c.order, c.number, c.actor, c.p)
		if c.want != (err == nil) || c.want != (rec.calls == 1) {
			t.Errorf("%s: err %v, database asked %d times", c.name, err, rec.calls)
		}
		if !c.want && !errors.Is(err, ErrBadRequest) {
			t.Errorf("%s: want ErrBadRequest, got %v", c.name, err)
		}
		if c.want && (rec.got.Courier != "Delhivery" || rec.got.Tracking != "1490811234567") {
			t.Errorf("%s: saved %+v", c.name, rec.got)
		}
	}

	for _, first := range []bool{true, false} {
		var mailed, changed int
		svc := &Service{Notify: func(_ context.Context, _, kind string) {
			if kind == MailReturnPickup {
				mailed++
			}
		}, Changed: func(context.Context, string) { changed++ }}
		book := &Book{Service: svc, Records: &pickupOnly{first: first}}
		if err := book.TeamReturnPickup(context.Background(), order, "R-1001", actor, ok); err != nil {
			t.Fatal(err)
		}
		if first && (mailed != 1 || changed != 0) || !first && (mailed != 0 || changed != 1) {
			t.Errorf("first %v: mailed %d, changed %d", first, mailed, changed)
		}
	}
}
