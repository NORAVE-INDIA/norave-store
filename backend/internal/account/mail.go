package account

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/http"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"
)

// Secret names Mission Control saves for sending email (Integrations, Gmail or Resend). As in Mission Control, Gmail
// is used when it is set up, then Resend. These are the names the settings are saved under, never their values.
//
//nolint:gosec // G101: setting names, not credentials
const (
	SecretResendKey     = "resend_api_key"
	SecretResendFrom    = "resend_from"
	SecretGmailAddress  = "gmail_address"
	SecretGmailPassword = "gmail_app_password"
)

// ErrMailOff means no way to send email is set up, so sign in by email code is closed.
var ErrMailOff = errors.New("email sending is not set up")

// ErrMailFailed means the email could not be sent just now. The log says why; the shopper is asked to try again.
var ErrMailFailed = errors.New("email could not be sent")

// How the email sender (Resend or Gmail) said no, for campaign emails, which wait or stop by it. Each wraps
// ErrMailFailed, so every other caller treats them as a failed send.
var (
	// ErrMailBusy: too many emails a second (429 rate_limit_exceeded); try again in a moment.
	ErrMailBusy = fmt.Errorf("%w: the sender asked to slow down", ErrMailFailed)
	// ErrMailQuota: the day's or month's emails are used up (429 daily_quota_exceeded or monthly_quota_exceeded, Gmail's 5.4.5).
	ErrMailQuota = fmt.Errorf("%w: the sender's emails for the day are used up", ErrMailFailed)
	// ErrMailDown: the sender had a problem of its own (5xx), could not be reached, or refused the key, domain or
	// password (401, 403, Gmail's 535); it took nothing, so try again later.
	ErrMailDown = fmt.Errorf("%w: the sender is having trouble", ErrMailFailed)
	// ErrMailRefused: the sender refused this email (for example a bad address); trying again will not help.
	ErrMailRefused = fmt.Errorf("%w: the sender refused the email", ErrMailFailed)
)

// Mail is one email to one person, with files attached when there are any (the invoice on the On its way email).
type Mail struct {
	To, Subject, Text, HTML string
	Files                   []File
	// Unsubscribe is the one click unsubscribe address of a marketing email (https), sent as the List-Unsubscribe
	// and List-Unsubscribe-Post headers (RFC 8058). Empty for every other email.
	Unsubscribe string
	// ReplyTo is where an answer goes, or "" for the sender's own address.
	ReplyTo string
}

// replyTo is the Reply-To address, or "" when there is none or it is not one plain address.
func replyTo(m Mail) string {
	a, err := mail.ParseAddress(m.ReplyTo)
	if err != nil || strings.ContainsAny(a.Address, "\r\n") {
		return ""
	}
	return a.Address
}

// unsubscribeHeaders are the two headers of a marketing email, or nil. An address that is not plain https, or
// that holds a character a header cannot carry, sends no headers (the link in the email still works).
func unsubscribeHeaders(link string) map[string]string {
	if !strings.HasPrefix(link, "https://") || strings.ContainsAny(link, "\r\n<> \"") {
		return nil
	}
	return map[string]string{"List-Unsubscribe": "<" + link + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"}
}

// File is one attached file.
type File struct {
	Name, Type string
	Data       []byte
}

// Mailer sends an email.
type Mailer interface {
	Send(ctx context.Context, m Mail) error
}

const mailTimeout = 10 * time.Second

// mailer is how the store sends email now: the test mailer, the stand-in mail catcher on this computer (development
// only), Gmail, or Resend. ErrMailOff when none.
func (s *Service) mailer(ctx context.Context) (Mailer, error) {
	if s.Mailer != nil {
		return s.Mailer, nil
	}
	// Set only on a local development run, and it wins there: the development Vault may hold the real Gmail or Resend
	// keys, and a walk on this computer must never mail a real inbox.
	if s.DevMailAddr != "" {
		return SMTP{Addr: s.DevMailAddr, From: "NORAVÉ <codes@norave.localhost>"}, nil
	}
	if s.Secrets != nil {
		addr, errAddr := s.Secrets.Get(ctx, SecretGmailAddress)
		pass, errPass := s.Secrets.Get(ctx, SecretGmailPassword)
		if errAddr == nil && errPass == nil && addr != "" && pass != "" {
			return Gmail{Address: addr, AppPassword: pass}, nil
		}
		key, errKey := s.Secrets.Get(ctx, SecretResendKey)
		from, errFrom := s.Secrets.Get(ctx, SecretResendFrom)
		if errKey == nil && errFrom == nil && key != "" && from != "" {
			return Resend{APIKey: key, From: from, HTTP: s.HTTP}, nil
		}
	}
	return nil, ErrMailOff
}

// SendMail sends one email through the sender set up now (the order emails use it too). ErrMailOff when none.
func (s *Service) SendMail(ctx context.Context, m Mail) error {
	ml, err := s.mailer(ctx)
	if err != nil {
		return err
	}
	return ml.Send(ctx, m)
}

// MailEnabled says whether sign in by email code works now.
func (s *Service) MailEnabled(ctx context.Context) bool {
	_, err := s.mailer(ctx)
	return err == nil
}

// Resend sends through Resend's API, from NORAVE's own domain.
type Resend struct {
	APIKey, From string
	HTTP         *http.Client
}

// ResendURL is Resend's send address.
const ResendURL = "https://api.resend.com/emails"

// Send posts the email to Resend.
func (r Resend) Send(ctx context.Context, m Mail) error {
	msg := map[string]any{"from": r.From, "to": []string{m.To}, "subject": m.Subject, "text": m.Text, "html": m.HTML}
	if h := unsubscribeHeaders(m.Unsubscribe); h != nil {
		msg["headers"] = h
	}
	if a := replyTo(m); a != "" {
		msg["reply_to"] = a
	}
	if len(m.Files) > 0 {
		files := make([]map[string]string, 0, len(m.Files))
		for _, f := range m.Files {
			files = append(files, map[string]string{"filename": f.Name, "content": base64.StdEncoding.EncodeToString(f.Data), "content_type": f.Type})
		}
		msg["attachments"] = files
	}
	body, err := json.Marshal(msg)
	if err != nil {
		return fmt.Errorf("resend body: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, mailTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, ResendURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("resend request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+r.APIKey)
	req.Header.Set("Content-Type", "application/json")
	c := r.HTTP
	if c == nil {
		c = &http.Client{Timeout: mailTimeout}
	}
	res, err := c.Do(req)
	if err != nil {
		return fmt.Errorf("%w: resend: %w", ErrMailFailed, err)
	}
	defer func() { _ = res.Body.Close() }()
	reply, _ := io.ReadAll(io.LimitReader(res.Body, 4<<10))
	switch {
	case res.StatusCode == http.StatusTooManyRequests && bytes.Contains(reply, []byte("quota_exceeded")):
		return ErrMailQuota
	case res.StatusCode == http.StatusTooManyRequests:
		return ErrMailBusy
	// 401 and 403 are the key or the sending domain, not this email: nothing goes until they are fixed.
	case res.StatusCode >= 500, res.StatusCode == http.StatusUnauthorized, res.StatusCode == http.StatusForbidden:
		return fmt.Errorf("%w: answered %d", ErrMailDown, res.StatusCode)
	case res.StatusCode >= 300:
		return fmt.Errorf("%w: answered %d", ErrMailRefused, res.StatusCode)
	}
	return nil
}

// Gmail sends through Gmail's own server with an app password (the free way, until Resend has the domain).
type Gmail struct {
	Address, AppPassword string
}

// Send sends through smtp.gmail.com with TLS.
func (g Gmail) Send(ctx context.Context, m Mail) error {
	const host = "smtp.gmail.com"
	auth := smtp.PlainAuth("", g.Address, g.AppPassword, host)
	return sendSMTP(ctx, host+":587", host, auth, "NORAVÉ <"+g.Address+">", g.Address, m, true)
}

// SMTP sends to a plain SMTP server with no sign in: the stand-in mail catcher on this computer (development only).
type SMTP struct {
	Addr, From string
}

// Send hands the email to the mail catcher.
func (s SMTP) Send(ctx context.Context, m Mail) error {
	host, _, _ := net.SplitHostPort(s.Addr)
	envelope := "codes@norave.localhost"
	if a, err := mail.ParseAddress(s.From); err == nil {
		envelope = a.Address
	}
	return sendSMTP(ctx, s.Addr, host, nil, s.From, envelope, m, false)
}

// notTaken is a no that came before the mail server took the email, so it surely did not go: refused for good (a bad
// address), the day's emails used up (Gmail's 5.4.5), or a trouble of the server's own, its password included.
func notTaken(step string, err error, thisEmail bool) error {
	kind := ErrMailDown
	var said *textproto.Error
	if errors.As(err, &said) && said.Code >= 500 {
		switch {
		case strings.Contains(said.Msg, "5.4.5"):
			kind = ErrMailQuota
		case thisEmail:
			kind = ErrMailRefused
		}
	}
	return fmt.Errorf("%w: %s: %w", kind, step, err)
}

// sendSMTP sends one email within the mail timeout. With needTLS the server must offer STARTTLS.
func sendSMTP(ctx context.Context, addr, host string, auth smtp.Auth, from, envelopeFrom string, m Mail, needTLS bool) error {
	ctx, cancel := context.WithTimeout(ctx, mailTimeout)
	defer cancel()
	conn, err := (&net.Dialer{}).DialContext(ctx, "tcp", addr)
	if err != nil {
		return notTaken("dial", err, false)
	}
	if dl, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(dl)
	}
	c, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return notTaken("hello", err, false)
	}
	defer func() { _ = c.Close() }()
	if ok, _ := c.Extension("STARTTLS"); ok {
		if err := c.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
			return notTaken("tls", err, false)
		}
	} else if needTLS {
		return fmt.Errorf("%w: the server offers no TLS", ErrMailDown)
	}
	if auth != nil {
		if err := c.Auth(auth); err != nil {
			return notTaken("sign in to the mail server", err, false)
		}
	}
	msg, err := buildMessage(from, m)
	if err != nil {
		return err
	}
	if err := c.Mail(envelopeFrom); err != nil {
		return notTaken("from", err, false)
	}
	if err := c.Rcpt(m.To); err != nil {
		return notTaken("to", err, true)
	}
	w, err := c.Data()
	if err != nil {
		return notTaken("data", err, true)
	}
	if _, err := w.Write(msg); err != nil {
		return fmt.Errorf("%w: write: %w", ErrMailFailed, err)
	}
	if err := w.Close(); err != nil {
		// An answer is a clear no. No answer is not: the email may have gone.
		if said := (*textproto.Error)(nil); errors.As(err, &said) {
			return notTaken("send", err, true)
		}
		return fmt.Errorf("%w: send: %w", ErrMailFailed, err)
	}
	// The message was accepted when Close returned. A connection that drops while saying goodbye changes nothing.
	_ = c.Quit()
	return nil
}

// buildMessage writes the email with a plain text part and an HTML part, inside a mixed part with the files when
// there are any. The address, the subject and the file names never carry a line break, so no header can be added
// through them.
func buildMessage(from string, m Mail) ([]byte, error) {
	names := ""
	for _, f := range m.Files {
		names += f.Name + f.Type
	}
	if strings.ContainsAny(m.To+m.Subject+from+names, "\r\n\"") {
		return nil, fmt.Errorf("%w: a header held a line break", ErrMailFailed)
	}
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return nil, fmt.Errorf("mail boundary: %w", err)
	}
	boundary := "norave-" + hex.EncodeToString(b)
	outer := boundary + "-mixed"
	// The sender's name carries the accent (NORAVÉ), so it is encoded the way mail headers need.
	if a, err := mail.ParseAddress(from); err == nil {
		from = a.String()
	}
	var buf bytes.Buffer
	fmt.Fprintf(&buf, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMIME-Version: 1.0\r\n",
		from, m.To, mime.QEncoding.Encode("utf-8", m.Subject), time.Now().Format(time.RFC1123Z))
	if a := replyTo(m); a != "" {
		fmt.Fprintf(&buf, "Reply-To: %s\r\n", a)
	}
	if h := unsubscribeHeaders(m.Unsubscribe); h != nil {
		fmt.Fprintf(&buf, "List-Unsubscribe: %s\r\nList-Unsubscribe-Post: %s\r\n", h["List-Unsubscribe"], h["List-Unsubscribe-Post"])
	}
	if len(m.Files) > 0 {
		fmt.Fprintf(&buf, "Content-Type: multipart/mixed; boundary=%q\r\n\r\n--%s\r\n", outer, outer)
	}
	fmt.Fprintf(&buf, "Content-Type: multipart/alternative; boundary=%q\r\n\r\n", boundary)
	for _, part := range []struct{ kind, body string }{{"text/plain", m.Text}, {"text/html", m.HTML}} {
		fmt.Fprintf(&buf, "--%s\r\nContent-Type: %s; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n", boundary, part.kind)
		qp := quotedprintable.NewWriter(&buf)
		if _, err := qp.Write([]byte(part.body)); err != nil {
			return nil, fmt.Errorf("mail body: %w", err)
		}
		if err := qp.Close(); err != nil {
			return nil, fmt.Errorf("mail body: %w", err)
		}
		buf.WriteString("\r\n")
	}
	fmt.Fprintf(&buf, "--%s--\r\n", boundary)
	if len(m.Files) > 0 {
		for _, f := range m.Files {
			fmt.Fprintf(&buf, "\r\n--%s\r\nContent-Type: %s; name=%q\r\nContent-Disposition: attachment; filename=%q\r\nContent-Transfer-Encoding: base64\r\n\r\n",
				outer, f.Type, f.Name, f.Name)
			enc := base64.StdEncoding.EncodeToString(f.Data)
			for len(enc) > 76 {
				buf.WriteString(enc[:76] + "\r\n")
				enc = enc[76:]
			}
			buf.WriteString(enc + "\r\n")
		}
		fmt.Fprintf(&buf, "--%s--\r\n", outer)
	}
	return buf.Bytes(), nil
}
