// Package groq holds what every store call to Groq shares: the key Mission Control's Vault copies to the store, how
// long Groq is left alone after it refuses, and its answer status. Voice search and the search that reads a long
// sentence both use it; each keeps its own rest, since one model's limit is not another's.
package groq

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

// Secrets is the part of the store secrets reader a Groq call needs.
type Secrets interface {
	Get(ctx context.Context, name string) (string, error)
}

const secretName = "groq_api_key" //nolint:gosec // G101: a setting name, not a credential

// Key is the Groq key, or "" when none is saved or it cannot be read. s may be nil (no STORE_SECRETS_KEY).
func Key(ctx context.Context, s Secrets) string {
	if s == nil {
		return ""
	}
	k, err := s.Get(ctx, secretName)
	if err != nil && !errors.Is(err, storesecrets.ErrNotSet) {
		slog.WarnContext(ctx, "Could not read the Groq key", "error", err)
	}
	return strings.TrimSpace(k)
}

// Status is Groq answering with something other than 200; only the status is kept, never the body.
type Status int

func (e Status) Error() string { return "groq answered " + http.StatusText(int(e)) }

// RestFor is how long Groq is left alone after this answer: a minute past its limit (429), ten when the key is
// refused (401, 403) or the plan has no credit left (402), none for anything else, such as a moment's server error.
func RestFor(status int) time.Duration {
	switch status {
	case http.StatusTooManyRequests:
		return time.Minute
	case http.StatusUnauthorized, http.StatusPaymentRequired, http.StatusForbidden:
		return 10 * time.Minute
	}
	return 0
}

// Rest is until when Groq is left alone (Unix nanoseconds). The zero value is not resting.
// shortcut: kept per API process, fine while the store runs one.
type Rest struct{ until atomic.Int64 }

// Resting is true while Groq is left alone.
func (r *Rest) Resting() bool { return time.Now().UnixNano() < r.until.Load() }

// Refused starts the rest an error calls for and returns it: 0 when the error is not a refusal that rests.
func (r *Rest) Refused(err error) time.Duration {
	var status Status
	if !errors.As(err, &status) {
		return 0
	}
	d := RestFor(int(status))
	if d > 0 {
		r.until.Store(time.Now().Add(d).UnixNano())
	}
	return d
}

// Clear ends a rest at once (tests, and nothing else).
func (r *Rest) Clear() { r.until.Store(0) }
