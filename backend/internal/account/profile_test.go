package account

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"slices"
	"testing"
)

type memProfile struct {
	p     Profile
	photo []byte
}

func (m *memStore) HasName(_ context.Context, id string) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := m.people[id]
	if !ok {
		return false, errNoSuchPerson
	}
	return NameOK(p.Name), nil
}

func (m *memStore) Profile(_ context.Context, id string) (Profile, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.profiles[id].p, nil
}

func (m *memStore) edit(id string, f func(*memProfile)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.profiles == nil {
		m.profiles = map[string]memProfile{}
	}
	p := m.profiles[id]
	f(&p)
	m.profiles[id] = p
}

func (m *memStore) SaveAbout(_ context.Context, id string, a About) error {
	m.edit(id, func(p *memProfile) {
		p.p.BirthDay, p.p.BirthMonth, p.p.AgeRange, p.p.Gender = a.BirthDay, a.BirthMonth, a.AgeRange, a.Gender
	})
	return nil
}

func (m *memStore) SavePicture(_ context.Context, id, picture string) error {
	m.edit(id, func(p *memProfile) { p.p.Picture, p.photo = picture, nil })
	return nil
}

func (m *memStore) SavePhoto(_ context.Context, id string, photo []byte) error {
	m.edit(id, func(p *memProfile) { p.p.Picture, p.photo = PictureUpload, photo })
	return nil
}

func (m *memStore) Photo(_ context.Context, id string) ([]byte, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if p := m.profiles[id]; p.p.Picture == PictureUpload && p.photo != nil {
		return p.photo, nil
	}
	return nil, ErrNoPhoto
}

// forgetNames leaves every person without a name, as an email code sign up starts.
func (m *memStore) forgetNames() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for id, p := range m.people {
		p.Name = ""
		m.people[id] = p
	}
}

// jpegOf is a w by h JPEG as base64, with an Exif block in front when exif is set.
func jpegOf(t *testing.T, w, h int, exif bool) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for x := range w {
		for y := range h {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 90, 255})
		}
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	out := b.Bytes()
	if exif {
		// An APP1 Exif block right after the start marker, as a phone writes the place a photo was taken.
		app1 := append([]byte{0xFF, 0xE1, 0x00, 0x10}, []byte("Exif\x00\x00GPSDATA!")...)
		out = append(append(append([]byte{}, out[:2]...), app1...), out[2:]...)
	}
	return base64.StdEncoding.EncodeToString(out)
}

func TestAboutCheck(t *testing.T) {
	cases := []struct {
		name string
		in   About
		ok   bool
	}{
		{"nothing given", About{}, true},
		{"all given", About{BirthDay: 29, BirthMonth: 2, AgeRange: "25-34", Gender: "woman"}, true},
		{"31 December", About{BirthDay: 31, BirthMonth: 12}, true},
		{"day without month", About{BirthDay: 5}, false},
		{"month without day", About{BirthMonth: 5}, false},
		{"31 April", About{BirthDay: 31, BirthMonth: 4}, false},
		{"30 February", About{BirthDay: 30, BirthMonth: 2}, false},
		{"month 13", About{BirthDay: 1, BirthMonth: 13}, false},
		{"under 18 range", About{AgeRange: "13-17"}, false},
		{"unknown gender", About{Gender: "x"}, false},
	}
	for _, c := range cases {
		if got := c.in.check(); got != c.ok {
			t.Errorf("%s: check = %v, want %v", c.name, got, c.ok)
		}
	}
}

func TestPictureOK(t *testing.T) {
	for p, want := range map[string]bool{"": true, "initial": true, "set:hat": true, "set:diamond": true,
		"upload": false, "set:": false, "set:unknown": false, "set:../hat": false, "https://x.com/a.jpg": false} {
		if got := pictureOK(p); got != want {
			t.Errorf("pictureOK(%q) = %v, want %v", p, got, want)
		}
	}
}

func TestProfilePhoto(t *testing.T) {
	got, ok := profilePhoto(jpegOf(t, 256, 256, true))
	if !ok {
		t.Fatal("a square JPEG was refused")
	}
	if bytes.Contains(got, []byte("Exif")) || bytes.Contains(got, []byte("GPSDATA")) {
		t.Error("the kept photo still carries what was hidden in the file")
	}
	for name, in := range map[string]string{
		"not square": jpegOf(t, 300, 200, false),
		"too small":  jpegOf(t, 64, 64, false),
		"too large":  jpegOf(t, 1100, 1100, false),
		"not base64": "%%%",
		"not a JPEG": base64.StdEncoding.EncodeToString(bytes.Repeat([]byte("png!"), 64)),
	} {
		if _, ok := profilePhoto(in); ok {
			t.Errorf("%s was kept", name)
		}
	}
}

// The account's own features wait until it has a name; the welcome's own saves never do.
func TestNameGate(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	r.mem.choices = map[string][]string{"hats": {"7"}}
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	r.mem.forgetNames()

	me, err := r.svc.Me(ctx, f.Token)
	if err != nil || !me.NeedsName {
		t.Fatalf("me = %+v, %v; want needs_name", me, err)
	}
	if _, err := r.svc.Sizes(ctx, f.Token); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("sizes without a name = %v", err)
	}
	if _, err := r.svc.SaveSize(ctx, f.Token, "hats", "7"); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("save a size without a name = %v", err)
	}
	if _, err := r.svc.Saved(ctx, f.Token); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("saved pieces without a name = %v", err)
	}
	if _, err := r.svc.Lists(ctx, f.Token); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("lists without a name = %v", err)
	}
	if _, err := r.svc.KeptCodes(ctx, f.Token); !errors.Is(err, ErrNameNeeded) {
		t.Errorf("codes without a name = %v", err)
	}
	// The welcome's own saves work before the name.
	if _, err := r.svc.SavePicture(ctx, f.Token, "set:hat"); err != nil {
		t.Errorf("picture before the name = %v", err)
	}
	if _, err := r.svc.SaveAbout(ctx, f.Token, About{AgeRange: "25-34"}); err != nil {
		t.Errorf("about before the name = %v", err)
	}
	// An empty name is refused, so the gate cannot be lifted with spaces.
	for _, bad := range []string{"   ", ".", "- 1", "\u200f"} {
		if _, err := r.svc.Update(ctx, f.Token, &bad, Choice{}); !errors.Is(err, ErrBadRequest) {
			t.Errorf("name %q = %v, want refused", bad, err)
		}
	}
	name := "Zoë" // letters beyond A to Z count
	if me, err = r.svc.Update(ctx, f.Token, &name, Choice{}); err != nil || me.NeedsName {
		t.Fatalf("after the name = %+v, %v", me, err)
	}
	if _, err := r.svc.Sizes(ctx, f.Token); err != nil {
		t.Errorf("sizes after the name = %v", err)
	}
	if _, err := r.svc.Sizes(ctx, "x"); !errors.Is(err, ErrSignedOut) {
		t.Errorf("no session = %v", err)
	}
}

func (m *memStore) SaveHomeApp(_ context.Context, id, system string) error {
	if m.homeApp == nil {
		m.homeApp = map[string][]string{}
	}
	m.homeApp[id] = append(m.homeApp[id], system)
	return nil
}

func (m *memStore) HomeAppSystems(_ context.Context, id string) ([]string, error) {
	return m.homeApp[id], nil
}

func TestHomeApp(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := r.svc.OpenedHomeApp(ctx, f.Token, "iphone"); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"", "other", "iPhone", "toaster"} {
		if err := r.svc.OpenedHomeApp(ctx, f.Token, bad); !errors.Is(err, ErrBadRequest) {
			t.Errorf("device %q = %v, want refused", bad, err)
		}
	}
	if got, err := r.svc.HomeApp(ctx, f.Token); err != nil || !slices.Equal(got, []string{"iphone"}) {
		t.Errorf("kept = %v, %v", got, err)
	}
	if err := r.svc.OpenedHomeApp(ctx, "x", "iphone"); !errors.Is(err, ErrSignedOut) {
		t.Errorf("save signed out = %v", err)
	}
	if _, err := r.svc.HomeApp(ctx, "x"); !errors.Is(err, ErrSignedOut) {
		t.Errorf("read signed out = %v", err)
	}
}

func TestProfileSaves(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	me, err := r.svc.SaveAbout(ctx, f.Token, About{BirthDay: 14, BirthMonth: 3, AgeRange: "25-34", Gender: "man"})
	if err != nil || me.Profile.BirthDay != 14 || me.Profile.BirthMonth != 3 || me.Profile.AgeRange != "25-34" || me.Profile.Gender != "man" {
		t.Fatalf("about = %+v, %v", me.Profile, err)
	}
	if _, err := r.svc.SaveAbout(ctx, f.Token, About{BirthDay: 31, BirthMonth: 2}); !errors.Is(err, ErrBadRequest) {
		t.Errorf("31 February = %v", err)
	}
	for _, bad := range []string{"upload", "set:nope", "anything"} {
		if _, err := r.svc.SavePicture(ctx, f.Token, bad); !errors.Is(err, ErrBadRequest) {
			t.Errorf("picture %q = %v", bad, err)
		}
	}
	if me, err = r.svc.SavePhoto(ctx, f.Token, jpegOf(t, 200, 200, false)); err != nil || me.Profile.Picture != PictureUpload {
		t.Fatalf("photo = %+v, %v", me.Profile, err)
	}
	if b, err := r.svc.Photo(ctx, f.Token); err != nil || len(b) < 100 {
		t.Errorf("read photo = %d bytes, %v", len(b), err)
	}
	if _, err := r.svc.SavePhoto(ctx, f.Token, jpegOf(t, 300, 200, false)); !errors.Is(err, ErrBadPhoto) {
		t.Errorf("a photo that is not square = %v", err)
	}
	// Choosing a NORAVÉ picture forgets their own photo.
	if me, err = r.svc.SavePicture(ctx, f.Token, "set:spur"); err != nil || me.Profile.Picture != "set:spur" {
		t.Fatalf("set picture = %+v, %v", me.Profile, err)
	}
	if _, err := r.svc.Photo(ctx, f.Token); !errors.Is(err, ErrNoPhoto) {
		t.Errorf("photo after another picture = %v", err)
	}
	if _, err := r.svc.SavePhoto(ctx, "x", jpegOf(t, 200, 200, false)); !errors.Is(err, ErrSignedOut) {
		t.Errorf("photo with no session = %v", err)
	}
}
