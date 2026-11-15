package catalog

import (
	"encoding/json"
	"testing"
)

func TestBatchRoute(t *testing.T) {
	read := func(slug string) (*Batch, string) {
		t.Helper()
		rec := get(t, "/v1/products/"+slug+"/batch")
		if rec.Code != 200 {
			t.Fatalf("%s: status %d %s", slug, rec.Code, rec.Body)
		}
		var body struct {
			Batch *Batch `json:"batch"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		return body.Batch, rec.Header().Get("Cache-Control")
	}
	b, cc := read("beta")
	if cc != "no-store" {
		t.Errorf("the live count must never be kept, cache-control %q", cc)
	}
	want := Batch{Label: "Batch 01", Pieces: 10, Reserved: 3, GoAhead: 6, ClosesOn: "2026-11-30", DispatchBy: "2027-01-15", NewDate: true, State: BatchTaking}
	if b == nil || *b != want {
		t.Errorf("beta batch %+v, want %+v", b, want)
	}
	if g, _ := read("gamma"); g == nil || g.State != BatchFull {
		t.Errorf("gamma batch %+v, want full", g)
	}
	if a, _ := read("alpha"); a != nil {
		t.Errorf("alpha has no batch, got %+v", a)
	}
	if rec := get(t, "/v1/products/Bad_Slug/batch"); rec.Code != 404 {
		t.Errorf("a bad slug: %d", rec.Code)
	}
}

func TestBatchOnTheProduct(t *testing.T) {
	rec := get(t, "/v1/products/beta")
	var body ProductResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Product.Batch == nil || body.Product.Batch.Reserved != 3 {
		t.Errorf("beta product batch %+v", body.Product.Batch)
	}
	rec = get(t, "/v1/products/alpha")
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Product.Batch != nil {
		t.Errorf("alpha must have batch null")
	}
}

func TestBatchClosedWhenNotTakingAndNotFull(t *testing.T) {
	r := fakeBatch(4, false)
	if b := batchOf(r); b.State != BatchClosed {
		t.Errorf("state %q", b.State)
	}
}
