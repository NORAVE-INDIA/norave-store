// Package internalcall receives the signed change notices Mission Control
// sends to the store (POST /internal/v1/events). The protocol is in
// ARCHITECTURE.md and the S5b spec: HMAC-SHA256 over a six line string,
// a five minute clock window, and a nonce that can be used once.
package internalcall

import (
	"encoding/base64"
	"fmt"
	"regexp"
	"strings"
)

// keyLen is the exact size of every signing key in bytes.
const keyLen = 32

var keyIDPattern = regexp.MustCompile(`^[a-z0-9]{1,8}$`)

// Keys maps a key id to its 32 byte key. The store accepts any of them, which
// is how a key is rotated: add the new one here, move it first in Mission
// Control, remove the old one later.
type Keys map[string][]byte

// ParseKeys reads the INTERNAL_HMAC_KEYS form "id:base64key[,id:base64key]".
// An empty string gives no keys. Any bad entry is an error, so a typo stops
// the app at start up instead of refusing every call later.
func ParseKeys(s string) (Keys, error) {
	keys := Keys{}
	if strings.TrimSpace(s) == "" {
		return keys, nil
	}
	for _, part := range strings.Split(s, ",") {
		id, b64, ok := strings.Cut(strings.TrimSpace(part), ":")
		if !ok || !keyIDPattern.MatchString(id) {
			return nil, fmt.Errorf("INTERNAL_HMAC_KEYS entries must look like id:base64key, with an id of 1 to 8 lowercase letters or digits")
		}
		key, err := base64.StdEncoding.DecodeString(b64)
		if err != nil || len(key) != keyLen {
			return nil, fmt.Errorf("INTERNAL_HMAC_KEYS key %q must be base64 of exactly %d bytes", id, keyLen)
		}
		if _, dup := keys[id]; dup {
			return nil, fmt.Errorf("INTERNAL_HMAC_KEYS lists key id %q twice", id)
		}
		keys[id] = key
	}
	return keys, nil
}

// RawSecrets returns the base64 text of every key, for the log scrubber.
func RawSecrets(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if _, b64, ok := strings.Cut(strings.TrimSpace(part), ":"); ok && b64 != "" {
			out = append(out, b64)
		}
	}
	return out
}
