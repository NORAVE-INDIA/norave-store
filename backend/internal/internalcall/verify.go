package internalcall

import (
	"crypto/hmac"
	"encoding/hex"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Reason says why a call was refused. It goes to the log, never to the caller.
type Reason string

// The reasons, in the order the checks run.
const (
	ReasonOK            Reason = ""
	ReasonMissingHeader Reason = "missing_header"
	ReasonUnknownKey    Reason = "unknown_key"
	ReasonBadTimestamp  Reason = "bad_timestamp"
	ReasonStale         Reason = "stale"
	ReasonBadSignature  Reason = "bad_signature"
	ReasonReplay        Reason = "replay"
)

const (
	maxTimestampDigits = 10
	clockWindow        = 300 * time.Second
	signatureHexLen    = 64
)

var (
	noncePattern   = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
	eventIDPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
)

// Verified is what a call that passed every check before the nonce carries.
type Verified struct {
	KeyID   string
	Nonce   string
	EventID string
}

// Check runs the checks that need no database, in the spec's order: required
// headers, key id known, timestamp is digits and inside the window, then the
// signature over the raw body. The nonce check comes after, in the store, so
// strangers cannot fill the nonce table.
func (k Keys) Check(method, path, rawQuery string, h http.Header, body []byte, now time.Time) (Verified, Reason) {
	keyID := h.Get(HeaderKeyID)
	ts := h.Get(HeaderTimestamp)
	nonce := h.Get(HeaderNonce)
	eventID := h.Get(HeaderEventID)
	sig := h.Get(HeaderSignature)
	if keyID == "" || ts == "" || nonce == "" || eventID == "" || sig == "" ||
		!noncePattern.MatchString(nonce) || !eventIDPattern.MatchString(eventID) {
		return Verified{}, ReasonMissingHeader
	}
	key, ok := k[keyID]
	if !ok {
		return Verified{}, ReasonUnknownKey
	}
	sent, ok := parseTimestamp(ts)
	if !ok {
		return Verified{}, ReasonBadTimestamp
	}
	if d := now.Sub(sent); d > clockWindow || d < -clockWindow {
		return Verified{}, ReasonStale
	}
	if rawQuery != "" || !strings.HasPrefix(sig, SignaturePrefix) {
		return Verified{}, ReasonBadSignature
	}
	got, err := hex.DecodeString(strings.TrimPrefix(sig, SignaturePrefix))
	if err != nil || len(got) != signatureHexLen/2 {
		return Verified{}, ReasonBadSignature
	}
	want, _ := hex.DecodeString(strings.TrimPrefix(Sign(key, Canonical(method, path, keyID, ts, nonce, body)), SignaturePrefix))
	if !hmac.Equal(got, want) {
		return Verified{}, ReasonBadSignature
	}
	return Verified{KeyID: keyID, Nonce: nonce, EventID: eventID}, ReasonOK
}

func parseTimestamp(s string) (time.Time, bool) {
	if len(s) > maxTimestampDigits {
		return time.Time{}, false
	}
	for _, c := range s {
		if c < '0' || c > '9' {
			return time.Time{}, false
		}
	}
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return time.Time{}, false
	}
	return time.Unix(n, 0), true
}
