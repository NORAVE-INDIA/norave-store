package logging

import "testing"

func TestMaskIP(t *testing.T) {
	cases := []struct{ in, want string }{
		{"203.0.113.77", "203.0.113.0"},
		{"2001:db8:abcd:1234:5678::1", "2001:db8:abcd::"},
		{"::ffff:203.0.113.77", "203.0.113.0"},
		{"", ""},
		{"not-an-ip", ""},
		{"203.0.113", ""},
	}
	for _, c := range cases {
		if got := maskIP(c.in); got != c.want {
			t.Errorf("maskIP(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}
