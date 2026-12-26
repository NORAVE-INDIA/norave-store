package account

import (
	"context"
	"errors"
	"slices"
	"testing"
)

// Onboarding profiles (migration 00055) on the shared dev branch: the saves, the database's own checks, Mission
// Control reading but never writing, and the profile going with a deleted account.
func TestDBProfile(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	got, tok := r.signIn(t, "profile", r.email("profile"))
	id := got.CustomerID

	if ok, err := r.store.HasName(ctx, id); err != nil || !ok {
		t.Fatalf("has name = %v, %v", ok, err)
	}
	if p, err := r.store.Profile(ctx, id); err != nil || p != (Profile{}) {
		t.Fatalf("empty profile = %+v, %v", p, err)
	}
	if err := r.store.SaveAbout(ctx, id, About{BirthDay: 29, BirthMonth: 2, AgeRange: "25-34", Gender: "another"}); err != nil {
		t.Fatal(err)
	}
	if err := r.store.SavePhoto(ctx, id, []byte(jpegOfBytes(t))); err != nil {
		t.Fatal(err)
	}
	p, err := r.store.Profile(ctx, id)
	if err != nil || p.BirthDay != 29 || p.BirthMonth != 2 || p.AgeRange != "25-34" || p.Gender != "another" || p.Picture != PictureUpload {
		t.Fatalf("profile = %+v, %v", p, err)
	}
	if b, err := r.store.Photo(ctx, id); err != nil || len(b) < 100 {
		t.Fatalf("photo = %d bytes, %v", len(b), err)
	}
	// A NORAVÉ picture forgets the photo; empty About answers are forgotten too.
	if err := r.store.SavePicture(ctx, id, "set:hat"); err != nil {
		t.Fatal(err)
	}
	if _, err := r.store.Photo(ctx, id); !errors.Is(err, ErrNoPhoto) {
		t.Errorf("photo after a NORAVÉ picture = %v", err)
	}
	if err := r.store.SaveAbout(ctx, id, About{}); err != nil {
		t.Fatal(err)
	}
	if p, _ := r.store.Profile(ctx, id); p != (Profile{Picture: "set:hat"}) {
		t.Errorf("after clearing = %+v", p)
	}

	// The database refuses what the service would never send.
	for name, q := range map[string]string{
		"31 April":             `UPDATE commerce.customer_profiles SET birth_day = 31, birth_month = 4 WHERE customer_id = $1`,
		"day without month":    `UPDATE commerce.customer_profiles SET birth_day = 3, birth_month = NULL WHERE customer_id = $1`,
		"their photo, no file": `UPDATE commerce.customer_profiles SET picture = 'upload', photo = NULL WHERE customer_id = $1`,
		"a picture by address": `UPDATE commerce.customer_profiles SET picture = 'https://x.com/a.jpg' WHERE customer_id = $1`,
		"an under 18 range":    `UPDATE commerce.customer_profiles SET age_range = '13-17' WHERE customer_id = $1`,
	} {
		if _, err := r.pool.Exec(ctx, q, uid(id)); err == nil {
			t.Errorf("%s was kept", name)
		}
	}
	// Mission Control reads the profile and never changes it.
	var gender *string
	if err := r.peer.QueryRow(ctx, `SELECT gender FROM commerce.customer_profiles WHERE customer_id = $1`, uid(id)).Scan(&gender); err != nil {
		t.Errorf("Mission Control cannot read the profile: %v", err)
	}
	if _, err := r.peer.Exec(ctx, `UPDATE commerce.customer_profiles SET gender = 'man' WHERE customer_id = $1`, uid(id)); !refused(err) {
		t.Errorf("Mission Control changed a profile: %v", err)
	}

	// Opened from the Home Screen (migration 00058): each device keeps its own day, one opened too long ago no longer
	// counts, and the rest of the profile stays as it was.
	for _, sys := range []string{"iphone", "mac", "iphone"} {
		if err := r.store.SaveHomeApp(ctx, id, sys); err != nil {
			t.Fatal(err)
		}
	}
	if got, err := r.store.HomeAppSystems(ctx, id); err != nil || !slices.Equal(got, []string{"iphone", "mac"}) {
		t.Errorf("home app = %v, %v", got, err)
	}
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customer_profiles SET home_app = home_app || jsonb_build_object('mac', current_date - 90) WHERE customer_id = $1`, uid(id)); err != nil {
		t.Fatal(err)
	}
	if got, err := r.store.HomeAppSystems(ctx, id); err != nil || !slices.Equal(got, []string{"iphone"}) {
		t.Errorf("after 90 days = %v, %v", got, err)
	}
	if p, _ := r.store.Profile(ctx, id); p != (Profile{Picture: "set:hat"}) {
		t.Errorf("profile after the home app = %+v", p)
	}

	// Deleting the account takes the profile with it.
	if res, err := r.store.Delete(ctx, HashToken(tok), r.email("profile")); err != nil || res != "deleted" {
		t.Fatalf("delete = %q, %v", res, err)
	}
	var n int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM commerce.customer_profiles WHERE customer_id = $1`, uid(id)).Scan(&n); err != nil || n != 0 {
		t.Errorf("profiles left after delete = %d, %v", n, err)
	}
}

// jpegOfBytes is a small square JPEG, as the service keeps it.
func jpegOfBytes(t *testing.T) string {
	t.Helper()
	b, ok := profilePhoto(jpegOf(t, 160, 160, false))
	if !ok {
		t.Fatal("test photo refused")
	}
	return string(b)
}
