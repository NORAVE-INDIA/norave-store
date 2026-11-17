package people

import "testing"

func TestParseContact(t *testing.T) {
	cases := []struct {
		in   string
		want Contact
		ok   bool
	}{
		{"9876543210", Contact{Phone, "+919876543210"}, true},
		{" 98765 43210 ", Contact{Phone, "+919876543210"}, true},
		{"+91 98765-43210", Contact{Phone, "+919876543210"}, true},
		{"919876543210", Contact{Phone, "+919876543210"}, true},
		{"09876543210", Contact{Phone, "+919876543210"}, true},
		{"(98765) 43210", Contact{Phone, "+919876543210"}, true},
		{"6000000000", Contact{Phone, "+916000000000"}, true},
		{"5876543210", Contact{}, false},
		{"98765432", Contact{}, false},
		{"98765432101", Contact{}, false},
		{"98765x43210", Contact{}, false},
		{"", Contact{}, false},
		{"+44 7911 123456", Contact{}, false},
		{"Test-A@Example.INVALID", Contact{Email, "test-a@example.invalid"}, true},
		{"  a@b.co ", Contact{Email, "a@b.co"}, true},
		{"a@b", Contact{}, false},
		{"@b.co", Contact{}, false},
		{"a@@b.co", Contact{}, false},
		{"a b@c.co", Contact{}, false},
		{"a@b.", Contact{}, false},
		{"a@.co", Contact{}, false},
		// A leading + must be +91 and 10 digits.
		{"+9876543210", Contact{}, false},
		{"+09876543210", Contact{}, false},
		{"+919876543210", Contact{Phone, "+919876543210"}, true},
		{"98765.43210", Contact{}, false},
		{"98765\u00a043210", Contact{}, false},
		// Hidden characters never pass in an email.
		{"a\u200b@b.co", Contact{}, false},
		{"a@b\u200d.co", Contact{}, false},
		{"a\u200e@b.co", Contact{}, false},
		{"a\u2028@b.co", Contact{}, false},
		{"a\u0085@b.co", Contact{}, false},
		{"a\u00a0@b.co", Contact{}, false},
		{"a\ufeff@b.co", Contact{}, false},
		// Domain shape: letters, digits, dashes and dots, no empty or dashed label.
		{"a@b..com", Contact{}, false},
		{"a@-b.com", Contact{}, false},
		{"a@b-.com", Contact{}, false},
		{"a@b.-com", Contact{}, false},
		{"a@b.com-", Contact{}, false},
		{"a@b_c.com", Contact{}, false},
		{"a@b!.com", Contact{}, false},
		{"a@sub-d.example.co.in", Contact{Email, "a@sub-d.example.co.in"}, true},
	}
	for _, c := range cases {
		got, ok := ParseContact(c.in)
		if ok != c.ok || got != c.want {
			t.Errorf("ParseContact(%q) = %+v, %v; want %+v, %v", c.in, got, ok, c.want, c.ok)
		}
	}
	long := make([]byte, 250)
	for i := range long {
		long[i] = 'a'
	}
	if _, ok := ParseContact(string(long) + "@b.co"); ok {
		t.Error("an email over 254 characters was accepted")
	}
}

func TestMasked(t *testing.T) {
	cases := []struct {
		c    Contact
		want string
	}{
		{Contact{Phone, "+919876543210"}, "+91 98••• ••210"},
		{Contact{Email, "asha@gmail.com"}, "a•••@gmail.com"},
		{Contact{Email, "é@x.co"}, "é•••@x.co"},
		{Contact{Email, "@x.co"}, ""},
		{Contact{Email, ""}, ""},
		{Contact{Phone, "+9198"}, ""},
	}
	for _, c := range cases {
		if got := c.c.Masked(); got != c.want {
			t.Errorf("Masked(%+v) = %q; want %q", c.c, got, c.want)
		}
	}
}
