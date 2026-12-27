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
	reply  string
	body   []byte
}

func (s *statusTrip) RoundTrip(r *http.Request) (*http.Response, error) {
	s.body, _ = io.ReadAll(r.Body)
	return &http.Response{StatusCode: s.status, Body: io.NopCloser(strings.NewReader(s.reply)), Header: http.Header{}}, nil
}

// Resend gets the headers in its own field, and each way it says no is told apart (campaign emails wait or stop by
// it), while staying an ErrMailFailed for the callers that only know that.
func TestResendUnsubscribeAndRefusals(t *testing.T) {
	trip := &statusTrip{status: 200, reply: `{"id":"x"}`}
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
	for _, c := range []struct {
		status int
		reply  string
		want   error
	}{
		{429, `{"statusCode":429,"name":"rate_limit_exceeded","message":"Too many requests"}`, ErrMailBusy},
		{429, `{"statusCode":429,"name":"daily_quota_exceeded","message":"You have reached your daily email sending quota."}`, ErrMailQuota},
		{429, `{"statusCode":429,"name":"monthly_quota_exceeded"}`, ErrMailQuota},
		{500, `{}`, ErrMailDown},
		{503, ``, ErrMailDown},
		{401, `{"name":"missing_api_key"}`, ErrMailDown},
		{403, `{"name":"invalid_from_address"}`, ErrMailDown},
		{422, `{"name":"validation_error"}`, ErrMailRefused},
	} {
		trip.status, trip.reply = c.status, c.reply
		err := r.Send(context.Background(), Mail{To: "b@example.com", Subject: "x"})
		if !errors.Is(err, c.want) || !errors.Is(err, ErrMailFailed) {
			t.Errorf("%d %s gave %v, want %v", c.status, c.reply, err, c.want)
		}
	}
}

func TestReplyTo(t *testing.T) {
	for in, want := range map[string]string{
		"care@example.com": "care@example.com", "NORAVÉ <care@example.com>": "care@example.com",
		"": "", "not an address": "", "a@example.com\r\nBcc: b@example.com": "",
	} {
		msg, err := buildMessage("NORAVÉ <a@example.com>", Mail{To: "b@example.com", Subject: "x", Text: "t", ReplyTo: in})
		if err != nil {
			t.Fatal(err)
		}
		if got := strings.Contains(string(msg), "Reply-To: "+want+"\r\n"); got != (want != "") || strings.Contains(string(msg), "Bcc") {
			t.Errorf("%q: %s", in, msg)
		}
	}
}
