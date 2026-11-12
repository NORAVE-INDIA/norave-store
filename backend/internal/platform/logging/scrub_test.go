package logging

import (
	"strings"
	"testing"
)

func TestScrubPatterns(t *testing.T) {
	cases := map[string]string{
		`GET https://oauth2.googleapis.com/tokeninfo?id_token=abc.def.ghi&x=1`:  "abc.def.ghi",
		`postgres://norave:SuperSecretPw@db.example.com:5432/dev`:               "SuperSecretPw",
		`Authorization: Bearer abcdefghijklmnop1234`:                            "abcdefghijklmnop1234",
		`razorpay key rzp_test_ABCDEFGH12345678 rejected`:                       "rzp_test_ABCDEFGH",
		`resend key re_ABCDEFGHIJKLMNOP_12345678abcd bad`:                       "re_ABCDEFGHIJKLMNOP",
		`jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmN`: "eyJhbGciOiJIUzI1NiJ9",
		`webhook ?signature=deadbeefcafebabe`:                                   "deadbeefcafebabe",
	}
	for in, secret := range cases {
		out := Scrub(in)
		if strings.Contains(out, secret) {
			t.Errorf("secret %q survived: %q", secret, out)
		}
		if !strings.Contains(out, "[redacted]") {
			t.Errorf("no redaction marker: %q", out)
		}
	}
	for _, keep := range []string{"GET /v1/products/brown-belt 200", "Order NRV-1042 paid, Rs 2,499 by UPI", "status=ok count=3"} {
		if Scrub(keep) != keep {
			t.Errorf("changed harmless text %q -> %q", keep, Scrub(keep))
		}
	}
}

func TestRegisteredSecretsAreHiddenInAnyShape(t *testing.T) {
	RegisterSecrets("uniqueKeyValue0123456789xyz", "short")
	out := Scrub("failed with uniqueKeyValue0123456789xyz in a plain sentence")
	if strings.Contains(out, "uniqueKeyValue0123456789xyz") || !strings.Contains(out, "[redacted]") {
		t.Fatalf("registered secret survived: %q", out)
	}
	// Values under 8 characters are ignored so ordinary words are never blanked.
	if got := Scrub("a short word"); got != "a short word" {
		t.Fatalf("short value was applied: %q", got)
	}
}
