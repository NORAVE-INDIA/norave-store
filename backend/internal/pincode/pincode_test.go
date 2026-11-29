package pincode

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestLocal(t *testing.T) {
	// The town a shopper writes, not the district: Hyderabad for Gachibowli, Noida for Gautam Buddha Nagar, and a
	// village pin code's one sub office (Walajabad, not Kancheepuram).
	for pin, city := range map[string]string{"110001": "Delhi", "500032": "Hyderabad", "201301": "Noida", "631605": "Walajabad"} {
		if p, ok := Local(pin); !ok || p.City != city {
			t.Errorf("%s = %+v %v, want %s", pin, p, ok, city)
		}
	}
	// Listed under Telangana and Andhra Pradesh: both are accepted, Telangana fills in.
	if p, ok := Local("504346"); !ok || p.State() != "36" || !p.In("37") || p.In("07") {
		t.Fatalf("504346 = %+v %v", p, ok)
	}
	if _, ok := Local("999999"); ok {
		t.Fatal("a pin code that does not exist was found")
	}
}

// The backup service answers pin codes missing from the list, and once it fails it is left alone for a minute.
func TestBackup(t *testing.T) {
	calls, fail := 0, false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if fail {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		_, _ = w.Write([]byte(`[{"Status":"Success","PostOffice":[{"District":"New Town","State":"Kerala"}]}]`))
	}))
	defer srv.Close()
	code := func(name string) string { return map[string]string{"Kerala": "32"}[name] }
	f := &Finder{Client: srv.Client(), BackupURL: srv.URL + "/", StateCode: code}
	ctx := context.Background()
	if p, ok := f.Find(ctx, "110001"); !ok || p.City != "Delhi" || calls != 0 {
		t.Fatalf("a listed pin code asked the backup: %+v %v calls=%d", p, ok, calls)
	}
	if p, ok := f.Find(ctx, "199999"); !ok || p.City != "New Town" || p.State() != "32" {
		t.Fatalf("backup answer %+v %v", p, ok)
	}
	fail = true
	if _, ok := f.Find(ctx, "199998"); ok {
		t.Fatal("a failed backup answered")
	}
	f.Find(ctx, "199997")
	if calls != 2 {
		t.Fatalf("backup asked %d times, want 2 (left alone after failing)", calls)
	}
	if _, ok := f.Find(ctx, "12345"); ok {
		t.Fatal("a 5 digit pin code was found")
	}
}
