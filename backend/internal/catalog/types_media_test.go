package catalog

import "testing"

func TestBuildImageEmptyBase(t *testing.T) {
	sizes := []byte(`[{"ratio":"4x5","width":640,"height":800,"key":"media/x/4x5/640.webp"}]`)
	if buildImage("", "a", 1, 1, sizes) != nil {
		t.Fatal("expected nil without a media base")
	}
	if img := buildImage("https://m.test", "a", 1, 1, sizes); img == nil || img.Sources[0].Src != "https://m.test/media/x/4x5/640.webp" {
		t.Fatalf("unexpected image %+v", img)
	}
}
