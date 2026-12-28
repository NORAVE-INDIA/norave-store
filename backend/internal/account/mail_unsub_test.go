package account

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/smtp"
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

// TestSMTPSaysNo: a mail server's no is told apart from no answer, so a campaign email waits when the password is
// refused or the day is used up, stops for a bad address, and is only given up when it may really have gone.
func TestSMTPSaysNo(t *testing.T) {
	for _, c := range []struct {
		name, auth, rcpt, end string
		want                  error
	}{
		{"password refused", "535 5.7.8 Username and Password not accepted", "", "", ErrMailDown},
		{"bad address", "", "550 5.1.1 no such user", "", ErrMailRefused},
		{"busy at the address", "", "450 4.2.1 try later", "", ErrMailDown},
		{"day used up", "", "550 5.4.5 Daily user sending limit exceeded", "", ErrMailQuota},
		{"day used up at the end", "", "", "550 5.4.5 Daily user sending limit exceeded", ErrMailQuota},
		{"refused at the end", "", "", "552 5.7.0 message content rejected", ErrMailRefused},
		{"no answer at the end", "", "", "hang up", nil},
		{"taken", "", "", "", nil},
	} {
		ln, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		go func() {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			defer func() { _ = conn.Close() }()
			in := bufio.NewReader(conn)
			say := func(set, ok string) {
				if set == "" {
					set = ok
				}
				_, _ = conn.Write([]byte(set + "\r\n"))
			}
			say("", "220 hello")
			for data := false; ; {
				line, err := in.ReadString('\n')
				if err != nil {
					return
				}
				switch {
				case data:
					if line == ".\r\n" {
						if data = false; c.end == "hang up" {
							return
						}
						say(c.end, "250 taken")
					}
				case strings.HasPrefix(line, "EHLO"):
					say("", "250-hi\r\n250 AUTH PLAIN")
				case strings.HasPrefix(line, "AUTH"):
					say(c.auth, "235 ok")
				case strings.HasPrefix(line, "RCPT"):
					say(c.rcpt, "250 ok")
				case strings.HasPrefix(line, "DATA"):
					data = true
					say("", "354 go on")
				default:
					say("", "250 ok")
				}
			}
		}()
		err = sendSMTP(context.Background(), ln.Addr().String(), "127.0.0.1", smtp.PlainAuth("", "a", "b", "127.0.0.1"),
			"NORAVÉ <a@example.com>", "a@example.com", Mail{To: "b@example.com", Subject: "Hi", Text: "Hi", HTML: "Hi"}, false)
		_ = ln.Close()
		clear := errors.Is(err, ErrMailDown) || errors.Is(err, ErrMailRefused) || errors.Is(err, ErrMailQuota)
		switch {
		case c.want != nil && (!errors.Is(err, c.want) || !errors.Is(err, ErrMailFailed)):
			t.Errorf("%s: %v, want %v", c.name, err, c.want)
		case c.want == nil && clear, c.name == "taken" && err != nil, c.end == "hang up" && !errors.Is(err, ErrMailFailed):
			t.Errorf("%s: %v", c.name, err)
		}
	}
	// Nothing listening: it surely did not go.
	if err := (SMTP{Addr: "127.0.0.1:1", From: "a@example.com"}).Send(context.Background(), Mail{To: "b@example.com"}); !errors.Is(err, ErrMailDown) {
		t.Errorf("not reached: %v", err)
	}
}
