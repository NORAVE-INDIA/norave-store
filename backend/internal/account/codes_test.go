package account

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func (m *memStore) KeptCodes(_ context.Context, customer string) ([]dbq.CodesKeptForRow, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.kept[customer], nil
}

// Your codes lists only the codes kept for the signed in shopper, in whole percent or rupees, with their end.
func TestKeptCodes(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	ses, err := r.svc.session(ctx, f.Token)
	if err != nil {
		t.Fatal(err)
	}
	ends := time.Date(2026, 12, 31, 18, 30, 0, 0, time.UTC)
	r.mem.kept = map[string][]dbq.CodesKeptForRow{
		ses.CustomerID: {
			{Code: "RIYA15", Kind: "percent", Value: 1500, EndsAt: pgtype.Timestamptz{Time: ends, Valid: true}},
			{Code: "THANKS500", Kind: "flat", Value: 50000, MinOrderPaise: 250000},
			{Code: "RIYAEACH", Kind: "flat", Value: 30000, Each: []byte(`[{"name":"Belt","kind":"percent","value":1000},{"name":"Hat","kind":"flat","value":30000}]`)},
		},
		"someone-else": {{Code: "AMAN20", Kind: "percent", Value: 2000}},
	}
	got, err := r.svc.KeptCodes(ctx, f.Token)
	if err != nil || len(got) != 3 {
		t.Fatalf("kept = %+v, %v", got, err)
	}
	if got[0].Percent != 15 || got[0].OffPaise != 0 || got[0].EndsAt == nil || !got[0].EndsAt.Equal(ends) {
		t.Errorf("percent code = %+v", got[0])
	}
	if got[1].OffPaise != 50000 || got[1].Percent != 0 || got[1].MinOrderPaise != 250000 || got[1].EndsAt != nil {
		t.Errorf("flat code = %+v", got[1])
	}
	// A code with its own saving on each product names each one.
	if e := got[2].Each; len(e) != 2 || e[0] != (KeptSaving{Name: "Belt", Percent: 10}) || e[1] != (KeptSaving{Name: "Hat", OffPaise: 30000}) {
		t.Errorf("each = %+v", got[2].Each)
	}
	if _, err := r.svc.KeptCodes(ctx, "x"); !errors.Is(err, ErrSignedOut) {
		t.Errorf("no session = %v", err)
	}
}
