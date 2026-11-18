package storesecrets

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// The shared test vector. Mission Control's tests pin the same bytes, so the
// two sides cannot drift. The expected hex was computed with an independent
// implementation (python cryptography, AES-256-GCM).
const (
	vectorName       = "turnstile_secret_key"
	vectorPlaintext  = "test-secret-value"
	vectorCiphertext = "3367a56fe896a778ff24e3a6c7881418e6ff9af6a74a049b9421eef284bebc1853"
)

func seq(n int) []byte {
	b := make([]byte, n)
	for i := range b {
		b[i] = byte(i)
	}
	return b
}

func TestSealMatchesSharedVector(t *testing.T) {
	got, err := seal(seq(32), seq(12), vectorName, []byte(vectorPlaintext))
	if err != nil {
		t.Fatalf("seal: %v", err)
	}
	if hex.EncodeToString(got) != vectorCiphertext {
		t.Fatalf("ciphertext = %x, want %s", got, vectorCiphertext)
	}
}

func TestOpenVectorAndBindings(t *testing.T) {
	ct, _ := hex.DecodeString(vectorCiphertext)
	key, nonce := seq(32), seq(12)
	got, err := open(key, nonce, vectorName, ct)
	if err != nil || string(got) != vectorPlaintext {
		t.Fatalf("open = %q, %v", got, err)
	}
	if _, err := open(key, nonce, "turnstile_site_key", ct); err == nil {
		t.Error("a ciphertext moved to another name must fail")
	}
	wrong := bytes.Repeat([]byte{9}, 32)
	if _, err := open(wrong, nonce, vectorName, ct); err == nil {
		t.Error("the wrong key must fail")
	}
	bad := append([]byte(nil), ct...)
	bad[0] ^= 1
	if _, err := open(key, nonce, vectorName, bad); err == nil {
		t.Error("a tampered ciphertext must fail")
	}
	if _, err := open(key, seq(11), vectorName, ct); err == nil {
		t.Error("a short nonce must fail")
	}
}

func TestParseKey(t *testing.T) {
	good := base64.StdEncoding.EncodeToString(seq(32))
	short := base64.StdEncoding.EncodeToString(seq(16))
	tests := []struct {
		name, in string
		ok       bool
	}{
		{"valid", good, true},
		{"valid with spaces", " " + good + "\n", true},
		{"empty", "", false},
		{"not base64", "!!!", false},
		{"wrong length", short, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := parseKey(tt.in)
			if (err == nil) != tt.ok {
				t.Fatalf("err = %v, want ok=%v", err, tt.ok)
			}
		})
	}
}

type fakeStore struct {
	rows  map[string]dbq.GetStoreSecretRow
	calls atomic.Int32
}

func (f *fakeStore) GetStoreSecret(_ context.Context, name *string) (dbq.GetStoreSecretRow, error) {
	f.calls.Add(1)
	r, ok := f.rows[*name]
	if !ok {
		return dbq.GetStoreSecretRow{}, pgx.ErrNoRows
	}
	return r, nil
}

func vectorRow(t *testing.T) dbq.GetStoreSecretRow {
	t.Helper()
	ct, _ := hex.DecodeString(vectorCiphertext)
	v := int32(1)
	return dbq.GetStoreSecretRow{Ciphertext: ct, Nonce: seq(12), KeyVersion: &v}
}

func newTestReader(t *testing.T, fs *fakeStore, now func() time.Time) *Reader {
	t.Helper()
	r, err := New(fs, base64.StdEncoding.EncodeToString(seq(32)))
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	r.now = now
	return r
}

func TestGetCachesForFiveMinutes(t *testing.T) {
	fs := &fakeStore{rows: map[string]dbq.GetStoreSecretRow{vectorName: vectorRow(t)}}
	clock := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	r := newTestReader(t, fs, func() time.Time { return clock })

	for i := 0; i < 3; i++ {
		v, err := r.Get(context.Background(), vectorName)
		if err != nil || v != vectorPlaintext {
			t.Fatalf("Get = %q, %v", v, err)
		}
	}
	if n := fs.calls.Load(); n != 1 {
		t.Fatalf("database reads = %d, want 1 (cached)", n)
	}
	clock = clock.Add(cacheTTL + time.Second)
	if _, err := r.Get(context.Background(), vectorName); err != nil {
		t.Fatal(err)
	}
	if n := fs.calls.Load(); n != 2 {
		t.Fatalf("database reads = %d after expiry, want 2", n)
	}
}

func TestGetWithinReadsAgainSooner(t *testing.T) {
	fs := &fakeStore{rows: map[string]dbq.GetStoreSecretRow{vectorName: vectorRow(t)}}
	clock := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	r := newTestReader(t, fs, func() time.Time { return clock })
	ctx := context.Background()
	if _, err := r.GetWithin(ctx, vectorName, 30*time.Second); err != nil {
		t.Fatal(err)
	}
	clock = clock.Add(20 * time.Second)
	if _, err := r.GetWithin(ctx, vectorName, 30*time.Second); err != nil || fs.calls.Load() != 1 {
		t.Fatalf("within 30 seconds it is remembered: reads %d, %v", fs.calls.Load(), err)
	}
	// A plain Get still remembers for five minutes.
	if _, err := r.Get(ctx, vectorName); err != nil || fs.calls.Load() != 1 {
		t.Fatalf("Get after 20 seconds: reads %d, %v", fs.calls.Load(), err)
	}
	clock = clock.Add(15 * time.Second)
	if _, err := r.GetWithin(ctx, vectorName, 30*time.Second); err != nil || fs.calls.Load() != 2 {
		t.Fatalf("after 35 seconds it is read again: reads %d, %v", fs.calls.Load(), err)
	}
}

func TestGetNotSet(t *testing.T) {
	fs := &fakeStore{rows: map[string]dbq.GetStoreSecretRow{}}
	r := newTestReader(t, fs, time.Now)
	_, err := r.Get(context.Background(), "nope")
	if !errors.Is(err, ErrNotSet) {
		t.Fatalf("err = %v, want ErrNotSet", err)
	}
	// A missing value is not cached, so saving it in Mission Control shows up at once.
	fs.rows["nope"] = vectorRow(t)
	if _, err := r.Get(context.Background(), "nope"); err == nil || errors.Is(err, ErrNotSet) {
		// the row is bound to another name, so decrypt must fail, not report not set
		t.Fatalf("err = %v, want a decrypt error", err)
	}
}

func TestGetRejectsUnknownKeyVersionAndTampering(t *testing.T) {
	row := vectorRow(t)
	v := int32(2)
	row.KeyVersion = &v
	fs := &fakeStore{rows: map[string]dbq.GetStoreSecretRow{vectorName: row}}
	r := newTestReader(t, fs, time.Now)
	if _, err := r.Get(context.Background(), vectorName); err == nil {
		t.Fatal("an unknown key version must fail")
	}
	row = vectorRow(t)
	row.Ciphertext[3] ^= 1
	fs.rows[vectorName] = row
	r = newTestReader(t, fs, time.Now)
	_, err := r.Get(context.Background(), vectorName)
	if err == nil || errors.Is(err, ErrNotSet) {
		t.Fatalf("err = %v, want a decrypt error", err)
	}
	if bytes.Contains([]byte(err.Error()), []byte(vectorPlaintext)) {
		t.Fatal("the error must never carry the value")
	}
}
