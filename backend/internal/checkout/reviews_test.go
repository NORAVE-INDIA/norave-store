package checkout

import (
	"bytes"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

func TestCheckReview(t *testing.T) {
	words := "The leather is soft and the stitching is even."
	cases := []struct {
		name string
		in   ReviewWrite
		want error
	}{
		{"stars and words", ReviewWrite{Stars: 5, Body: words}, nil},
		{"with photos", ReviewWrite{Stars: 4, Body: words, Photos: []string{testPhoto(t, 300, 200), testPhoto(t, 200, 300)}}, nil},
		{"no stars", ReviewWrite{Stars: 0, Body: words}, ErrBadRequest},
		{"six stars", ReviewWrite{Stars: 6, Body: words}, ErrBadRequest},
		{"three letters are enough", ReviewWrite{Stars: 3, Body: "Fab"}, nil},
		{"too few letters", ReviewWrite{Stars: 3, Body: "Ok"}, ErrReviewWords},
		{"spaces do not count", ReviewWrite{Stars: 3, Body: "  O     \n\n\n   "}, ErrReviewWords},
		{"too many letters", ReviewWrite{Stars: 3, Body: strings.Repeat("a", 1001)}, ErrReviewWords},
		{"five photos", ReviewWrite{Stars: 5, Body: words, Photos: []string{testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100)}}, nil},
		{"six photos", ReviewWrite{Stars: 5, Body: words, Photos: []string{testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100), testPhoto(t, 100, 100)}}, ErrBadRequest},
		{"a photo that is not one", ReviewWrite{Stars: 5, Body: words, Photos: []string{"%%%"}}, ErrBadPhoto},
		{"fits true to size", ReviewWrite{Stars: 5, Body: words, Fit: "true"}, nil},
		{"runs small", ReviewWrite{Stars: 5, Body: words, Fit: "small"}, nil},
		{"runs large", ReviewWrite{Stars: 5, Body: words, Fit: "large"}, nil},
		{"a fit that is not an answer", ReviewWrite{Stars: 5, Body: words, Fit: "medium"}, ErrBadRequest},
	}
	for _, c := range cases {
		_, _, _, err := checkReview(c.in)
		if !errors.Is(err, c.want) {
			t.Errorf("%s: err %v, want %v", c.name, err, c.want)
		}
	}
}

func TestCheckReviewCleansTheWords(t *testing.T) {
	_, body, _, err := checkReview(ReviewWrite{Stars: 5, Body: "  Fits true to size.\r\n\r\n\r\n\r\nThe brim\x00 holds its shape.\u200b  "})
	if err != nil {
		t.Fatal(err)
	}
	if want := "Fits true to size.\n\nThe brim holds its shape."; body != want {
		t.Fatalf("body %q, want %q", body, want)
	}
}

func TestReviewPhotoKeepsNothingHidden(t *testing.T) {
	raw, _ := base64.StdEncoding.DecodeString(testPhoto(t, 300, 200))
	// A phone's photo carries its place in an APP1 (Exif) block right after the start of the file.
	exif := append([]byte{0xFF, 0xE1, 0x00, 0x16}, []byte("Exif\x00\x00GPS 30.9N 75.8E")...)
	withPlace := append(append(append([]byte{}, raw[:2]...), exif...), raw[2:]...)
	out, ok := reviewPhoto(base64.StdEncoding.EncodeToString(withPlace))
	if !ok {
		t.Fatal("a real photo with details was refused")
	}
	if bytes.Contains(out, []byte("Exif")) || bytes.Contains(out, []byte("GPS")) {
		t.Fatal("the saved photo still carries its hidden details")
	}
	if _, ok := reviewPhoto("%%%"); ok {
		t.Fatal("a photo that is not one was taken")
	}
}

func TestLineReviewWords(t *testing.T) {
	cases := []struct {
		state, reason string
		inReturn      bool
		want, words   string
	}{
		{"waiting", "", false, "waiting", ""},
		{"shown", "", false, "shown", ""},
		{"hidden", "personal", false, "hidden", "It shares personal details, which we keep off the store."},
		{"shown", "", true, "returned", "The piece went back to us, so its review is not shown."},
		{"waiting", "", true, "returned", "The piece went back to us, so its review is not shown."},
	}
	for _, c := range cases {
		state, words := reviewState(c.state, c.reason, c.inReturn)
		if state != c.want || words != c.words {
			t.Errorf("%s/%s/%v: %q %q, want %q %q", c.state, c.reason, c.inReturn, state, words, c.want, c.words)
		}
	}
	for _, r := range []string{"abuse", "personal", "off_topic", "advertising"} {
		if _, words := reviewState("hidden", r, false); words == "" {
			t.Errorf("no words for the reason %s", r)
		}
	}
}
