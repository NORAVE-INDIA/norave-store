package storesecrets

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func connect(t *testing.T, envName string) *pgx.Conn {
	t.Helper()
	url := os.Getenv(envName)
	if url == "" {
		t.Fatalf("%s is empty: it is needed when NORAVE_DB_TESTS=1", envName)
	}
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		t.Fatalf("%s is not a valid database url", envName)
	}
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		t.Fatalf("connect with %s: %v", envName, err)
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	return conn
}

// Mission Control's role writes a row, the store's role reads and decrypts it.
// Off unless NORAVE_DB_TESTS=1. The row is removed afterwards.
func TestPeerWritesStoreReads(t *testing.T) {
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1 to run them on the dev branch")
	}
	_ = godotenv.Load(filepath.Join("..", "..", "..", ".env"))
	api := connect(t, "DATABASE_URL")
	peer := connect(t, "PEER_DATABASE_URL")
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var exists bool
	if err := api.QueryRow(ctx, "SELECT to_regclass('vault.store_secrets') IS NOT NULL").Scan(&exists); err != nil || !exists {
		t.Skip("vault.store_secrets is missing: run Mission Control's migrations first")
	}

	// A throwaway key, so this test needs no real secret.
	key := make([]byte, keyLen)
	nonce := make([]byte, nonceLen)
	suffix := make([]byte, 6)
	for _, b := range [][]byte{key, nonce, suffix} {
		if _, err := rand.Read(b); err != nil {
			t.Fatalf("random: %v", err)
		}
	}
	// Store secret names use the test_ prefix: the table only allows a-z, 0-9 and _, so a hyphen
	// (test-) is refused.
	name := "test_" + hex.EncodeToString(suffix)
	const plain = "test-secret-value"
	ct, err := seal(key, nonce, name, []byte(plain))
	if err != nil {
		t.Fatalf("seal: %v", err)
	}
	t.Cleanup(func() {
		if _, err := peer.Exec(context.Background(), "DELETE FROM vault.store_secrets WHERE name = $1", name); err != nil {
			t.Errorf("cleanup of the test row %s failed, remove it by hand: %v", name, err)
		}
	})
	if _, err := peer.Exec(ctx,
		"INSERT INTO vault.store_secrets (name, ciphertext, nonce, key_version) VALUES ($1, $2, $3, 1)",
		name, ct, nonce); err != nil {
		t.Fatalf("peer insert: %v", err)
	}

	r, err := New(dbq.New(api), base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	got, err := r.Get(ctx, name)
	if err != nil || got != plain {
		t.Fatalf("Get = %q, %v", got, err)
	}
	if _, err := r.Get(ctx, name+"x"); !errors.Is(err, ErrNotSet) {
		t.Fatalf("missing name err = %v, want ErrNotSet", err)
	}
	// The store role may read but never write the table.
	if _, err := api.Exec(ctx, "DELETE FROM vault.store_secrets WHERE name = $1", name); err == nil {
		t.Error("store_api must not delete store secrets")
	}
}
