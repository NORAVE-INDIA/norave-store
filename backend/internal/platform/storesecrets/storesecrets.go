// Package storesecrets reads the integration keys Mission Control saves for
// the store (vault.store_secrets) and decrypts them with STORE_SECRETS_KEY.
//
// The format is shared with Mission Control and pinned by a test vector in both
// repos: AES-256-GCM, a 12 byte nonce stored in its own column, and the
// additional data "norave.store_secrets.v1|" + name, so a ciphertext copied
// to another row fails to decrypt. Plaintext is never logged or put in errors.
package storesecrets

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

const (
	keyLen      = 32
	nonceLen    = 12
	aadPrefix   = "norave.store_secrets.v1|"
	keyVersion1 = 1
	cacheTTL    = 5 * time.Minute
	readTimeout = 5 * time.Second
)

// ErrNotSet means Mission Control has not saved a value under that name.
var ErrNotSet = errors.New("store secret is not set")

// ErrUnreadable means a value is saved but this server's STORE_SECRETS_KEY cannot open it: it was saved by a
// Mission Control with another key (the local one and staging share the development database).
var ErrUnreadable = errors.New("store secret was saved with another key")

// Store is the one query the reader needs (satisfied by *dbq.Queries).
type Store interface {
	GetStoreSecret(ctx context.Context, name *string) (dbq.GetStoreSecretRow, error)
}

type cached struct {
	value   string
	readAt  time.Time
	expires time.Time
}

// Reader returns decrypted store secrets, cached for five minutes each.
type Reader struct {
	store Store
	aead  cipher.AEAD
	now   func() time.Time

	mu    sync.Mutex
	cache map[string]cached
}

// New builds a reader from STORE_SECRETS_KEY (base64 of 32 bytes).
func New(store Store, keyBase64 string) (*Reader, error) {
	key, err := parseKey(keyBase64)
	if err != nil {
		return nil, err
	}
	aead, err := newGCM(key)
	if err != nil {
		return nil, err
	}
	return &Reader{store: store, aead: aead, now: time.Now, cache: map[string]cached{}}, nil
}

// Get returns the plaintext saved under name, or ErrNotSet.
func (r *Reader) Get(ctx context.Context, name string) (string, error) {
	return r.GetWithin(ctx, name, cacheTTL)
}

// GetWithin is Get with a shorter memory: a value read more than maxAge ago is read again. The payments switch
// uses it, so a change in Mission Control reaches checkout within about half a minute.
func (r *Reader) GetWithin(ctx context.Context, name string, maxAge time.Duration) (string, error) {
	r.mu.Lock()
	if c, ok := r.cache[name]; ok && r.now().Before(c.expires) && r.now().Sub(c.readAt) < maxAge {
		r.mu.Unlock()
		return c.value, nil
	}
	r.mu.Unlock()

	ctx, cancel := context.WithTimeout(ctx, readTimeout)
	defer cancel()
	row, err := r.store.GetStoreSecret(ctx, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotSet
	}
	if err != nil {
		return "", fmt.Errorf("read store secret %s: %w", name, err)
	}
	if row.KeyVersion == nil || *row.KeyVersion != keyVersion1 {
		return "", fmt.Errorf("store secret %s uses a key version this build cannot read", name)
	}
	plain, err := openWith(r.aead, row.Nonce, name, row.Ciphertext)
	if err != nil {
		return "", fmt.Errorf("decrypt store secret %s: %w: %w", name, ErrUnreadable, err)
	}
	value := string(plain)

	r.mu.Lock()
	r.cache[name] = cached{value: value, readAt: r.now(), expires: r.now().Add(cacheTTL)}
	r.mu.Unlock()
	return value, nil
}

func parseKey(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, errors.New("STORE_SECRETS_KEY is empty")
	}
	key, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		return nil, errors.New("STORE_SECRETS_KEY is not valid base64")
	}
	if len(key) != keyLen {
		return nil, fmt.Errorf("STORE_SECRETS_KEY must decode to %d bytes, got %d", keyLen, len(key))
	}
	return key, nil
}

func newGCM(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, fmt.Errorf("build cipher: %w", err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("build gcm: %w", err)
	}
	return aead, nil
}

func aad(name string) []byte { return []byte(aadPrefix + name) }

// seal encrypts plaintext. The store only reads in production; this exists so
// the shared test vector can be checked and tests can write rows.
func seal(key, nonce []byte, name string, plaintext []byte) ([]byte, error) {
	if len(nonce) != nonceLen {
		return nil, errors.New("nonce must be 12 bytes")
	}
	aead, err := newGCM(key)
	if err != nil {
		return nil, err
	}
	return aead.Seal(nil, nonce, plaintext, aad(name)), nil
}

func open(key, nonce []byte, name string, ciphertext []byte) ([]byte, error) {
	aead, err := newGCM(key)
	if err != nil {
		return nil, err
	}
	return openWith(aead, nonce, name, ciphertext)
}

func openWith(aead cipher.AEAD, nonce []byte, name string, ciphertext []byte) ([]byte, error) {
	if len(nonce) != nonceLen {
		return nil, errors.New("nonce must be 12 bytes")
	}
	plain, err := aead.Open(nil, nonce, ciphertext, aad(name))
	if err != nil {
		// Never wrap the library error: keep the message free of any detail.
		return nil, errors.New("authentication failed")
	}
	return plain, nil
}
