package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestNetworkKey(t *testing.T) {
	cases := []struct{ in, want string }{
		{"203.0.113.8", "203.0.113.8"},
		{"2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64"},
		{"2001:db8:1:2:1111:2222:3333:4444", "2001:db8:1:2::/64"},
		{"2001:db8:1:3::1", "2001:db8:1:3::/64"},
		{"::ffff:203.0.113.8", "203.0.113.8"},
		{"not an address", "not an address"},
	}
	for _, c := range cases {
		if got := networkKey(c.in); got != c.want {
			t.Errorf("networkKey(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

// Redeem code guesses count a whole /48, so a home's many /64s share one day of tries.
func TestWideNetworkKey(t *testing.T) {
	for in, want := range map[string]string{
		"2001:db8:1:2::1":    "2001:db8:1::/48",
		"2001:db8:1:ffff::9": "2001:db8:1::/48",
		"203.0.113.8":        "203.0.113.8",
	} {
		if got := prefixKey(in, 48); got != want {
			t.Errorf("prefixKey(%q, 48) = %q, want %q", in, got, want)
		}
	}
}

func TestRateLimitNetworkSharesOneAllowancePerIPv6Network(t *testing.T) {
	h := RateLimitNetwork(2)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) }))
	call := func(ip string) int {
		r := httptest.NewRequest(http.MethodPost, "/v1/notify", nil)
		r.Header.Set("CF-Connecting-IP", ip)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	// Three different addresses in one /64 use one allowance of two.
	if call("2001:db8:9:9::1") != 200 || call("2001:db8:9:9:ffff::2") != 200 {
		t.Fatal("the first two joins from the network should pass")
	}
	if code := call("2001:db8:9:9:1234:5678:9abc:def0"); code != http.StatusTooManyRequests {
		t.Errorf("a third address in the same /64 = %d, want 429", code)
	}
	if code := call("2001:db8:9:a::1"); code != 200 {
		t.Errorf("another /64 = %d, want 200", code)
	}
}
