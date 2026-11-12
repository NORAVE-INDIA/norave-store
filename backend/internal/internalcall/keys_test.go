package internalcall

import (
	"encoding/base64"
	"strings"
	"testing"
)

func TestParseKeys(t *testing.T) {
	good := base64.StdEncoding.EncodeToString(make([]byte, 32))
	short := base64.StdEncoding.EncodeToString(make([]byte, 31))
	cases := []struct {
		name    string
		in      string
		wantLen int
		wantErr bool
	}{
		{"empty", "", 0, false},
		{"one", "k1:" + good, 1, false},
		{"two", "k1:" + good + ",k2:" + good, 2, false},
		{"spaces around", " k1:" + good + " , k2:" + good + " ", 2, false},
		{"no colon", "k1" + good, 0, true},
		{"upper case id", "K1:" + good, 0, true},
		{"id too long", "abcdefghi:" + good, 0, true},
		{"31 byte key", "k1:" + short, 0, true},
		{"not base64", "k1:@@@", 0, true},
		{"duplicate id", "k1:" + good + ",k1:" + good, 0, true},
		{"trailing comma", "k1:" + good + ",", 0, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			k, err := ParseKeys(tc.in)
			if (err != nil) != tc.wantErr || len(k) != tc.wantLen {
				t.Fatalf("got %d keys, err %v", len(k), err)
			}
			if err != nil && strings.Contains(err.Error(), good) {
				t.Fatal("the error repeats a key")
			}
		})
	}
}

func TestRawSecrets(t *testing.T) {
	got := RawSecrets("k1:AAAA, k2:BBBB")
	if len(got) != 2 || got[0] != "AAAA" || got[1] != "BBBB" {
		t.Fatalf("got %v", got)
	}
}
