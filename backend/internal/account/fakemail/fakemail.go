// Package fakemail is a stand-in inbox for development and tests: a tiny SMTP server that keeps the last emails it
// was handed in memory, and a page that lists them. It speaks just enough SMTP for the store's own sender (HELO or
// EHLO, MAIL, RCPT, DATA, QUIT, with no sign in and no TLS) and must only ever listen on this computer.
package fakemail

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"html/template"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/http"
	"net/mail"
	"strings"
	"sync"
	"time"
)

// Message is one email the stand-in inbox received.
type Message struct {
	To       string    `json:"to"`
	Subject  string    `json:"subject"`
	Text     string    `json:"text"`
	Received time.Time `json:"received"`
}

// Inbox keeps the newest messages.
type Inbox struct {
	mu     sync.Mutex
	msgs   []Message
	Max    int           // how many to keep; 50 when zero
	OnMail func(Message) // called after each email is kept, outside the lock; nil for none
}

func (b *Inbox) add(m Message) {
	b.keep(m)
	if b.OnMail != nil {
		b.OnMail(m)
	}
}

func (b *Inbox) keep(m Message) {
	b.mu.Lock()
	defer b.mu.Unlock()
	limit := b.Max
	if limit <= 0 {
		limit = 50
	}
	b.msgs = append([]Message{m}, b.msgs...)
	if len(b.msgs) > limit {
		b.msgs = b.msgs[:limit]
	}
}

// Messages are the kept messages, newest first.
func (b *Inbox) Messages() []Message {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]Message(nil), b.msgs...)
}

// Serve answers SMTP on the listener until the context ends.
func (b *Inbox) Serve(ctx context.Context, l net.Listener) error {
	go func() {
		<-ctx.Done()
		_ = l.Close()
	}()
	for {
		c, err := l.Accept()
		if err != nil {
			if ctx.Err() != nil || errors.Is(err, net.ErrClosed) {
				return nil
			}
			return err
		}
		go b.session(c)
	}
}

const maxMessage = 256 << 10

func (b *Inbox) session(c net.Conn) {
	defer func() { _ = c.Close() }()
	_ = c.SetDeadline(time.Now().Add(30 * time.Second))
	r := bufio.NewReader(io.LimitReader(c, maxMessage*2))
	say := func(s string) { _, _ = io.WriteString(c, s+"\r\n") }
	say("220 norave stand-in inbox")
	var to string
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return
		}
		cmd := strings.ToUpper(strings.TrimSpace(line))
		switch {
		case strings.HasPrefix(cmd, "EHLO"), strings.HasPrefix(cmd, "HELO"):
			say("250 norave")
		case strings.HasPrefix(cmd, "MAIL FROM"):
			say("250 ok")
		case strings.HasPrefix(cmd, "RCPT TO:"):
			to = strings.Trim(strings.TrimSpace(line[len("RCPT TO:"):]), "<> \r\n")
			say("250 ok")
		case cmd == "DATA":
			say("354 end with a dot")
			var buf strings.Builder
			for {
				l, err := r.ReadString('\n')
				if err != nil {
					return
				}
				if l == ".\r\n" || l == ".\n" {
					break
				}
				buf.WriteString(strings.TrimPrefix(l, "."))
				if buf.Len() > maxMessage {
					say("552 too big")
					return
				}
			}
			b.add(parse(to, buf.String()))
			say("250 kept")
		case cmd == "RSET", cmd == "NOOP":
			say("250 ok")
		case cmd == "QUIT":
			say("221 bye")
			return
		default:
			say("502 not here")
		}
	}
}

// parse reads the subject and the plain text part.
func parse(to, raw string) Message {
	m := Message{To: to, Received: time.Now()}
	msg, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		m.Text = raw
		return m
	}
	dec := new(mime.WordDecoder)
	if s, err := dec.DecodeHeader(msg.Header.Get("Subject")); err == nil {
		m.Subject = s
	}
	_, params, err := mime.ParseMediaType(msg.Header.Get("Content-Type"))
	if err != nil || params["boundary"] == "" {
		body, _ := io.ReadAll(msg.Body)
		m.Text = string(body)
		return m
	}
	mr := multipart.NewReader(msg.Body, params["boundary"])
	for {
		p, err := mr.NextPart()
		if err != nil {
			return m
		}
		if strings.HasPrefix(p.Header.Get("Content-Type"), "text/plain") {
			var body io.Reader = p
			if strings.EqualFold(p.Header.Get("Content-Transfer-Encoding"), "quoted-printable") {
				body = quotedprintable.NewReader(p)
			}
			text, _ := io.ReadAll(body)
			m.Text = string(text)
			return m
		}
	}
}

var page = template.Must(template.New("p").Parse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Stand-in inbox</title><meta http-equiv="refresh" content="5">
<body style="font-family:system-ui;max-width:640px;margin:2rem auto;padding:0 1rem">
<h1 style="font-size:1.2rem">Stand-in inbox (this computer only)</h1>
{{range .}}<article style="border-top:1px solid #ccc;padding:1rem 0"><p><b>{{.Subject}}</b><br>To {{.To}} at {{.Received.Format "3:04:05 PM"}}</p><pre style="white-space:pre-wrap">{{.Text}}</pre></article>{{else}}<p>No emails yet.</p>{{end}}`))

// Handler shows the inbox: a page at / (refreshing every 5 seconds) and the messages as JSON at /messages.json.
func (b *Inbox) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /messages.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(b.Messages())
	})
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_ = page.Execute(w, b.Messages())
	})
	return mux
}
