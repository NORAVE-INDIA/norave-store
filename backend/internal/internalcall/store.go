package internalcall

import (
	"context"
	"encoding/hex"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// NonceTTL is how long a nonce is remembered. A timestamp up to 300 seconds in
// the future stays acceptable until 600 seconds after the call arrived, so
// exactly 10 minutes would leave a gap at the edge. The database query holds
// the same 15 minutes (db/queries/internal.sql).
const NonceTTL = 15 * time.Minute

// Outcome is what recording a verified call led to.
type Outcome int

// The outcomes of Record.
const (
	Accepted  Outcome = iota // new event stored
	Replay                   // the nonce was used before
	Duplicate                // the event id arrived before (a retry)
)

// Recorder stores the nonce and the event. It is an interface so the HTTP
// tests need no database.
type Recorder interface {
	Record(ctx context.Context, v Verified, ev Event) (Outcome, error)
}

// PGStore keeps nonces and events in the shared database, so every store
// instance agrees and nothing is held in memory.
type PGStore struct{ pool *pgxpool.Pool }

// NewPGStore wraps the app pool.
func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

// Record claims the nonce, stores the event once and tidies old rows, all in
// one transaction. A replayed nonce changes nothing.
func (s *PGStore) Record(ctx context.Context, v Verified, ev Event) (Outcome, error) {
	id, err := parseUUID(ev.EventID)
	if err != nil {
		return Accepted, err
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return Accepted, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := dbq.New(s.pool).WithTx(tx)

	n, err := q.InsertInternalNonce(ctx, dbq.InsertInternalNonceParams{Nonce: v.Nonce, KeyID: v.KeyID})
	if err != nil {
		return Accepted, fmt.Errorf("save nonce: %w", err)
	}
	if n == 0 {
		return Replay, nil
	}
	out := Accepted
	n, err = q.InsertInternalEvent(ctx, dbq.InsertInternalEventParams{
		EventID: id, Event: ev.Event, Entity: ev.Entity, EntityID: ev.EntityID,
		EntityVersion: ev.EntityVersion, Tags: ev.Tags,
	})
	if err != nil {
		return Accepted, fmt.Errorf("save event: %w", err)
	}
	if n == 0 {
		out = Duplicate
	}
	if err := tx.Commit(ctx); err != nil {
		return Accepted, fmt.Errorf("commit: %w", err)
	}
	s.tidy(ctx)
	return out, nil
}

// tidy removes expired nonces and old events, at most 500 of each per call. It
// runs after the commit and only logs a failure: housekeeping must never turn
// a good call into an error.
func (s *PGStore) tidy(ctx context.Context) {
	q := dbq.New(s.pool)
	if _, err := q.DeleteExpiredInternalNonces(ctx); err != nil {
		slog.WarnContext(ctx, "Could not remove expired nonces", "error", err)
	}
	if _, err := q.DeleteOldInternalEvents(ctx); err != nil {
		slog.WarnContext(ctx, "Could not remove old change notices", "error", err)
	}
}

func parseUUID(s string) (pgtype.UUID, error) {
	var u pgtype.UUID
	if len(s) != 36 {
		return u, fmt.Errorf("bad event id")
	}
	raw, err := hex.DecodeString(s[0:8] + s[9:13] + s[14:18] + s[19:23] + s[24:36])
	if err != nil || len(raw) != 16 {
		return u, fmt.Errorf("bad event id")
	}
	copy(u.Bytes[:], raw)
	u.Valid = true
	return u, nil
}
