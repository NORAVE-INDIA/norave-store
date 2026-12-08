package account

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

// Campaign emails carry the one click unsubscribe headers (RFC 8058); only a clean https link is used.
func TestUnsubscribeHeaders(t *testing.T) {
	cases := map[string]bool{
		"https://norave.in/v1/unsubscribe/abc": true,
		"":                                     false,
		"http://localhost:8100/v1/unsubscribe/abc":  false,
		"https://norave.in/v1/unsubscribe/a>b":      false,
		"https://norave.in/x\r\nBcc: b@example.com": false,
		"https://norave.in/a b":                     false,
	}
	for link, want := range cases {
		h := unsubscribeHeaders(link)
		if (h != nil) != want {
			t.Errorf("%q: headers %v, want some = %v", link, h, want)
		}
		if want && (h["List-Unsubscribe"] != "<"+link+">" || h["List-Unsubscribe-Post"] != "List-Unsubscribe=One-Click") {
			t.Errorf("%q: headers %v", link, h)
		}
	}
}

func TestBuildMessageWritesUnsubscribeHeaders(t *testing.T) {
	msg, err := buildMessage("NORAVÉ <a@example.com>", Mail{To: "b@example.com", Subject: "x", Text: "t",
		Unsubscribe: "https://norave.in/v1/unsubscribe/abc"})
	if err != nil {
		t.Fatal(err)
	}
	s := string(msg)
	if !strings.Contains(s, "List-Unsubscribe: <https://norave.in/v1/unsubscribe/abc>\r\n") ||
		!strings.Contains(s, "List-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n") {
		t.Fatalf("headers missing:\n%s", s)
	}
	plain, _ := buildMessage("NORAVÉ <a@example.com>", Mail{To: "b@example.com", Subject: "x", Text: "t"})
	if strings.Contains(string(plain), "List-Unsubscribe") {
		t.Fatal("an order or code email got unsubscribe headers")
	}
}

type statusTrip struct {
	status int
	body   []byte
}

func (s *statusTrip) RoundTrip(r *http.Request) (*http.Response, error) {
	s.body, _ = io.ReadAll(r.Body)
	return &http.Response{StatusCode: s.status, Body: io.NopCloser(strings.NewReader(`{}`)), Header: http.Header{}}, nil
}

// Resend gets the headers in its own field, and its 429 (busy, or the day's emails used up) is ErrMailBusy, which
// is still an ErrMailFailed for the callers that only know that.
func TestResendUnsubscribeAndBusy(t *testing.T) {
	trip := &statusTrip{status: 200}
	r := Resend{APIKey: "k", From: "NORAVÉ <news@example.com>", HTTP: &http.Client{Transport: trip}}
	if err := r.Send(context.Background(), Mail{To: "b@example.com", Subject: "x", Unsubscribe: "https://norave.in/v1/unsubscribe/abc"}); err != nil {
		t.Fatal(err)
	}
	var got struct {
		Headers map[string]string `json:"headers"`
	}
	if err := json.Unmarshal(trip.body, &got); err != nil || got.Headers["List-Unsubscribe-Post"] != "List-Unsubscribe=One-Click" {
		t.Fatalf("headers sent: %s (%v)", trip.body, err)
	}
	trip.status = http.StatusTooManyRequests
	err := r.Send(context.Background(), Mail{To: "b@example.com", Subject: "x"})
	if !errors.Is(err, ErrMailBusy) || !errors.Is(err, ErrMailFailed) {
		t.Fatalf("429 gave %v", err)
	}
	trip.status = 500
	if err := r.Send(context.Background(), Mail{To: "b@example.com", Subject: "x"}); errors.Is(err, ErrMailBusy) || !errors.Is(err, ErrMailFailed) {
		t.Fatalf("500 gave %v", err)
	}
}
