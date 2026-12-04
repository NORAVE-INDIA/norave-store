package account

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func (m *memStore) SavedPieces(_ context.Context, customer string) ([]dbq.SavedPieceIDsRow, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]dbq.SavedPieceIDsRow{}, m.saved[customer]...), nil
}

func (m *memStore) CountSaved(_ context.Context, customer string) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.saved[customer]), nil
}

func (m *memStore) SaveProduct(_ context.Context, customer string, id pgtype.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.saved == nil {
		m.saved = map[string][]dbq.SavedPieceIDsRow{}
	}
	for _, r := range m.saved[customer] {
		if r.ProductID == id {
			return nil
		}
	}
	row := dbq.SavedPieceIDsRow{ProductID: id, SavedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}}
	m.saved[customer] = append([]dbq.SavedPieceIDsRow{row}, m.saved[customer]...)
	return nil
}

func (m *memStore) Unsave(_ context.Context, customer string, id pgtype.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := m.saved[customer][:0:0]
	for _, r := range m.saved[customer] {
		if r.ProductID != id {
			list = append(list, r)
		}
	}
	m.saved[customer] = list
	return nil
}

func (m *memStore) LiveProductID(_ context.Context, slug string) (pgtype.UUID, error) {
	if id, ok := m.live[slug]; ok {
		return id, nil
	}
	return pgtype.UUID{}, pgx.ErrNoRows
}

func pid(b byte) pgtype.UUID { return pgtype.UUID{Bytes: [16]byte{b}, Valid: true} }

func TestSavedPieces(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	r.mem.live = map[string]pgtype.UUID{"ranch-hat": pid(1), "belt": pid(2)}
	// The belt stops being live: still saved, no longer shown.
	r.svc.Cards = func(_ context.Context, ids []pgtype.UUID) (map[pgtype.UUID]catalog.Card, error) {
		out := map[pgtype.UUID]catalog.Card{}
		for _, id := range ids {
			if id == pid(1) {
				out[id] = catalog.Card{Slug: "ranch-hat", Name: "Ranch hat"}
			}
		}
		return out, nil
	}
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, slug := range []string{"ranch-hat", "ranch-hat", "belt"} {
		if err := r.svc.Save(ctx, f.Token, slug, true); err != nil {
			t.Fatalf("save %s: %v", slug, err)
		}
	}
	got, err := r.svc.Saved(ctx, f.Token)
	if err != nil || len(got) != 1 || got[0].Slug != "ranch-hat" {
		t.Fatalf("saved = %+v, %v (saving twice is one, a piece not live is hidden)", got, err)
	}
	if err := r.svc.Save(ctx, f.Token, "gone", true); !errors.Is(err, ErrNoSuchPiece) {
		t.Errorf("saving a piece not on the store = %v", err)
	}
	if err := r.svc.Save(ctx, f.Token, "gone", false); err != nil {
		t.Errorf("letting go of a piece not on the store = %v", err)
	}
	if err := r.svc.Save(ctx, f.Token, "ranch-hat", false); err != nil {
		t.Fatal(err)
	}
	if got, _ := r.svc.Saved(ctx, f.Token); len(got) != 0 {
		t.Errorf("after letting go = %+v", got)
	}
	if err := r.svc.Save(ctx, "x", "belt", true); !errors.Is(err, ErrSignedOut) {
		t.Errorf("no session = %v", err)
	}
}

func TestSavedPiecesStopAtTheMost(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	r.mem.live = map[string]pgtype.UUID{"one-more": pid(9)}
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	me, err := r.svc.Who(ctx, f.Token)
	if err != nil {
		t.Fatal(err)
	}
	r.mem.saved = map[string][]dbq.SavedPieceIDsRow{me: make([]dbq.SavedPieceIDsRow, MaxSaved)}
	if err := r.svc.Save(ctx, f.Token, "one-more", true); !errors.Is(err, ErrTooManySaved) {
		t.Errorf("save past %d = %v", MaxSaved, err)
	}
}
