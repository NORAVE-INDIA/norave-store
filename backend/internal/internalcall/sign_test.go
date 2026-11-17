package internalcall

import (
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

func vectorKeys(t *testing.T) Keys {
	t.Helper()
	k, err := ParseKeys(vectorKeyID + ":" + vectorKeyB64)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func TestSharedVector(t *testing.T) {
	got := Canonical(vectorMethod, vectorPath, vectorKeyID, vectorTimestamp, vectorNonce, []byte(vectorBody))
	if got != vectorCanonical {
		t.Fatalf("canonical string drifted:\n%q\nwant\n%q", got, vectorCanonical)
	}
	if string(vectorKeys(t)[vectorKeyID]) != vectorKeyRaw {
		t.Fatal("the base64 vector key does not decode to the raw vector key")
	}
	if sig := Sign([]byte(vectorKeyRaw), got); sig != vectorSignature {
		t.Fatalf("signature drifted: %s want %s", sig, vectorSignature)
	}
	if strings.HasSuffix(got, "\n") {
		t.Fatal("canonical string must have no trailing newline")
	}
}

// signedHeaders builds the headers of a correctly signed call.
func signedHeaders(keys Keys, keyID, ts, nonce, eventID string, body []byte) http.Header {
	h := http.Header{}
	h.Set(HeaderKeyID, keyID)
	h.Set(HeaderTimestamp, ts)
	h.Set(HeaderNonce, nonce)
	h.Set(HeaderEventID, eventID)
	h.Set(HeaderSignature, Sign(keys[keyID], Canonical("POST", vectorPath, keyID, ts, nonce, body)))
	return h
}

const vectorEventID = "018f0000-0000-7000-8000-000000000001"

func TestCheckAcceptsTheVector(t *testing.T) {
	keys := vectorKeys(t)
	h := signedHeaders(keys, vectorKeyID, vectorTimestamp, vectorNonce, vectorEventID, []byte(vectorBody))
	if h.Get(HeaderSignature) != vectorSignature {
		t.Fatal("test helper no longer builds the vector signature")
	}
	v, reason := keys.Check("POST", vectorPath, "", h, []byte(vectorBody), time.Unix(vectorNow, 0))
	if reason != ReasonOK || v.KeyID != "k1" || v.Nonce != vectorNonce || v.EventID != vectorEventID {
		t.Fatalf("got %+v %q", v, reason)
	}
}

func TestEachChangeBreaksTheSignature(t *testing.T) {
	keys := vectorKeys(t)
	now := time.Unix(vectorNow, 0)
	body := []byte(vectorBody)
	good := func() http.Header {
		return signedHeaders(keys, vectorKeyID, vectorTimestamp, vectorNonce, vectorEventID, body)
	}
	cases := []struct {
		name   string
		method string
		path   string
		query  string
		hdr    func(http.Header)
		body   []byte
		want   Reason
	}{
		{"untouched", "POST", vectorPath, "", func(http.Header) {}, body, ReasonOK},
		{"method", "PUT", vectorPath, "", func(http.Header) {}, body, ReasonBadSignature},
		{"path", "POST", "/internal/v1/event", "", func(http.Header) {}, body, ReasonBadSignature},
		{"query string", "POST", vectorPath, "a=1", func(http.Header) {}, body, ReasonBadSignature},
		{"one body byte", "POST", vectorPath, "", func(http.Header) {}, append(append([]byte{}, body[:10]...), append([]byte{'X'}, body[11:]...)...), ReasonBadSignature},
		{"body longer by a space", "POST", vectorPath, "", func(http.Header) {}, append(append([]byte{}, body...), ' '), ReasonBadSignature},
		{"timestamp", "POST", vectorPath, "", func(h http.Header) { h.Set(HeaderTimestamp, "1760000001") }, body, ReasonBadSignature},
		{"nonce", "POST", vectorPath, "", func(h http.Header) { h.Set(HeaderNonce, "BAAAAAAAAAAAAAAAAAAAAA") }, body, ReasonBadSignature},
		{"key id swapped to another known key", "POST", vectorPath, "", func(h http.Header) { h.Set(HeaderKeyID, "k2") }, body, ReasonBadSignature},
		{"unknown key id", "POST", vectorPath, "", func(h http.Header) { h.Set(HeaderKeyID, "zz") }, body, ReasonUnknownKey},
		{"signature without prefix", "POST", vectorPath, "", func(h http.Header) { h.Set(HeaderSignature, strings.TrimPrefix(vectorSignature, "v1=")) }, body, ReasonBadSignature},
		{"signature not hex", "POST", vectorPath, "", func(h http.Header) { h.Set(HeaderSignature, "v1=zz") }, body, ReasonBadSignature},
		{"upper case hex still decodes to the same bytes", "POST", vectorPath, "", func(h http.Header) {
			h.Set(HeaderSignature, "v1="+strings.ToUpper(strings.TrimPrefix(vectorSignature, "v1=")))
		}, body, ReasonOK},
	}
	keys["k2"] = make([]byte, 32)
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			h := good()
			tc.hdr(h)
			_, reason := keys.Check(tc.method, tc.path, tc.query, h, tc.body, now)
			if reason != tc.want {
				t.Fatalf("got %q want %q", reason, tc.want)
			}
		})
	}
}

func TestMissingHeaders(t *testing.T) {
	keys := vectorKeys(t)
	for _, name := range []string{HeaderKeyID, HeaderTimestamp, HeaderNonce, HeaderEventID, HeaderSignature} {
		t.Run(name, func(t *testing.T) {
			h := signedHeaders(keys, vectorKeyID, vectorTimestamp, vectorNonce, vectorEventID, []byte(vectorBody))
			h.Del(name)
			if _, r := keys.Check("POST", vectorPath, "", h, []byte(vectorBody), time.Unix(vectorNow, 0)); r != ReasonMissingHeader {
				t.Fatalf("got %q", r)
			}
		})
	}
	t.Run("short nonce", func(t *testing.T) {
		h := signedHeaders(keys, vectorKeyID, vectorTimestamp, "short", vectorEventID, []byte(vectorBody))
		if _, r := keys.Check("POST", vectorPath, "", h, []byte(vectorBody), time.Unix(vectorNow, 0)); r != ReasonMissingHeader {
			t.Fatalf("got %q", r)
		}
	})
}

func TestTimestampWindow(t *testing.T) {
	keys := vectorKeys(t)
	body := []byte(vectorBody)
	base := vectorNow
	cases := []struct {
		name string
		ts   string
		now  int64
		want Reason
	}{
		{"299 seconds old", strconv.FormatInt(base, 10), base + 299, ReasonOK},
		{"300 seconds old", strconv.FormatInt(base, 10), base + 300, ReasonOK},
		{"301 seconds old", strconv.FormatInt(base, 10), base + 301, ReasonStale},
		{"299 seconds ahead", strconv.FormatInt(base, 10), base - 299, ReasonOK},
		{"300 seconds ahead", strconv.FormatInt(base, 10), base - 300, ReasonOK},
		{"301 seconds ahead", strconv.FormatInt(base, 10), base - 301, ReasonStale},
		{"letters", "17600000a0", base, ReasonBadTimestamp},
		{"negative", "-1760000000", base, ReasonBadTimestamp},
		{"decimal", "1760000000.5", base, ReasonBadTimestamp},
		{"eleven digits", "17600000000", base, ReasonBadTimestamp},
		{"plus sign", "+760000000", base, ReasonBadTimestamp},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			h := signedHeaders(keys, vectorKeyID, tc.ts, vectorNonce, vectorEventID, body)
			if _, r := keys.Check("POST", vectorPath, "", h, body, time.Unix(tc.now, 0)); r != tc.want {
				t.Fatalf("got %q want %q", r, tc.want)
			}
		})
	}
}

func TestTwoKeysAccepted(t *testing.T) {
	other := make([]byte, 32)
	other[0] = 9
	keys := vectorKeys(t)
	keys["k2"] = other
	body := []byte(vectorBody)
	for _, id := range []string{"k1", "k2"} {
		h := signedHeaders(keys, id, vectorTimestamp, vectorNonce, vectorEventID, body)
		if _, r := keys.Check("POST", vectorPath, "", h, body, time.Unix(vectorNow, 0)); r != ReasonOK {
			t.Fatalf("key %s refused: %q", id, r)
		}
	}
}

func TestNonceKeptLongerThanTheWindow(t *testing.T) {
	// A call dated 300 seconds ahead is acceptable until 600 seconds after it arrived.
	if NonceTTL < 2*clockWindow+time.Minute {
		t.Fatalf("nonce lives %s, too short for a %s window", NonceTTL, clockWindow)
	}
}
