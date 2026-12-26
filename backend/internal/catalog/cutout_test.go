package catalog

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Alpha has a see-through picture, beta's has no file ready to use, and gamma has none.
func (fakeStore) GetProductCutout(_ context.Context, slug string) (dbq.GetProductCutoutRow, error) {
	switch slug {
	case "alpha":
		return dbq.GetProductCutoutRow{Name: sp("Alpha"), Variants: []byte(lookPhoto), Width: ip(1600), Height: ip(2400), SubjectBox: []int32{200, 0, 1000, 2160}}, nil
	case "beta":
		return dbq.GetProductCutoutRow{Name: sp("Beta"), Variants: []byte(`[]`), Width: ip(100), Height: ip(100)}, nil
	}
	return dbq.GetProductCutoutRow{}, pgx.ErrNoRows
}

func TestCutoutRoute(t *testing.T) {
	read := func(slug string) *Cutout {
		t.Helper()
		rec := get(t, "/v1/products/"+slug+"/cutout")
		var body struct {
			Cutout *Cutout `json:"cutout"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || rec.Code != 200 {
			t.Fatalf("%s: status %d %s, err %v", slug, rec.Code, rec.Body, err)
		}
		return body.Cutout
	}
	a := read("alpha")
	if a == nil || a.Name != "Alpha" || a.Image == nil || a.Image.Width != 640 || a.Image.Height != 960 {
		t.Fatalf("alpha: %+v, want its whole picture and never the cropped one", a)
	}
	if a.ShiftX != 12.5 || a.ShiftY != 10 {
		t.Errorf("alpha moves by %v, %v, want 12.5, 10", a.ShiftX, a.ShiftY)
	}
	for _, slug := range []string{"beta", "gamma", "nothing-here"} {
		if c := read(slug); c != nil {
			t.Errorf("%s: %+v, want none", slug, c)
		}
	}
	if rec := get(t, "/v1/products/Bad_Slug/cutout"); rec.Code != 404 {
		t.Errorf("a bad slug: %d", rec.Code)
	}
}

func TestStandingIgnoresABoxThatCannotBe(t *testing.T) {
	for _, box := range [][]int32{nil, {1, 2, 3}, {10, 0, 10, 50}, {0, 0, 101, 50}, {0, 0, 50, 101}, {-1, 0, 50, 50}, {0, 50, 50, 50}} {
		if x, y := standing(100, 100, box); x != 0 || y != 0 {
			t.Errorf("%v moves the picture by %v, %v", box, x, y)
		}
	}
}
