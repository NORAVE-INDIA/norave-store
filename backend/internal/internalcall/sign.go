package internalcall

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"
)

// Header names of a signed call.
const (
	HeaderKeyID     = "X-Norave-Key-Id"
	HeaderTimestamp = "X-Norave-Timestamp"
	HeaderNonce     = "X-Norave-Nonce"
	HeaderEventID   = "X-Norave-Event-Id"
	HeaderSignature = "X-Norave-Signature"
)

// SignaturePrefix starts every signature header value.
const SignaturePrefix = "v1="

// Canonical builds the string that is signed: six lines joined by a newline,
// no trailing newline. The last line is the lowercase hex SHA-256 of the raw body.
func Canonical(method, path, keyID, timestamp, nonce string, body []byte) string {
	sum := sha256.Sum256(body)
	return strings.Join([]string{
		"NORAVE-HMAC-V1",
		strings.ToUpper(method),
		path,
		keyID,
		timestamp,
		nonce,
		hex.EncodeToString(sum[:]),
	}, "\n")
}

// Sign returns the signature header value for a canonical string.
func Sign(key []byte, canonical string) string {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(canonical))
	return SignaturePrefix + hex.EncodeToString(m.Sum(nil))
}
