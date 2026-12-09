// Package payments talks to the payment engines (S9a): Razorpay for real and test money, and the store's own
// simulator for testing without any keys. Which one checkout uses is the payments switch Mission Control writes.
// Paid is only ever decided on the server: a signature from Razorpay, or a payment fetched back from Razorpay.
// Keys and signatures are never logged.
package payments

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// RazorpayBase is Razorpay's API address.
const RazorpayBase = "https://api.razorpay.com/v1"

// Errors a Razorpay call can give. Anything else is a passing problem worth retrying.
var (
	ErrBadKeys    = errors.New("payments: Razorpay refused the keys")
	ErrRefused    = errors.New("payments: Razorpay refused the request")
	ErrBadSignal  = errors.New("payments: the signature does not match")
	ErrNotPayment = errors.New("payments: not a payment Razorpay knows")
)

// Razorpay is one set of keys. Client is nil in production use (a 10 second client is made).
type Razorpay struct {
	KeyID         string
	KeySecret     string
	WebhookSecret string
	Base          string // RazorpayBase unless a test points it elsewhere
	Client        *http.Client
}

// Mode is "test" or "live" from the key ID.
func (r *Razorpay) Mode() string {
	if strings.HasPrefix(r.KeyID, "rzp_live_") {
		return "live"
	}
	return "test"
}

// Payment is a Razorpay payment as checkout needs it.
type Payment struct {
	ID          string `json:"id"`
	OrderID     string `json:"order_id"`
	AmountPaise int64  `json:"amount"`
	Currency    string `json:"currency"`
	// Status is created, authorized, captured, refunded or failed.
	Status string `json:"status"`
	Method string `json:"method"`
	// Reason is Razorpay's plain description of a failure.
	Reason string `json:"error_description"`
}

// Refund is a Razorpay refund.
type Refund struct {
	ID          string `json:"id"`
	PaymentID   string `json:"payment_id"`
	AmountPaise int64  `json:"amount"`
	// Status is pending, processed or failed.
	Status string `json:"status"`
	// Receipt is the store's refund row id, sent with the refund.
	Receipt string `json:"receipt"`
}

func (r *Razorpay) client() *http.Client {
	if r.Client != nil {
		return r.Client
	}
	return &http.Client{Timeout: 10 * time.Second}
}

func (r *Razorpay) base() string {
	if r.Base != "" {
		return r.Base
	}
	return RazorpayBase
}

// call sends one request and decodes the answer into out. The body is never logged.
func (r *Razorpay) call(ctx context.Context, method, path string, body any, out any) error {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return fmt.Errorf("razorpay %s: %w", path, err)
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, r.base()+path, rd)
	if err != nil {
		return fmt.Errorf("razorpay %s: %w", path, err)
	}
	req.SetBasicAuth(r.KeyID, r.KeySecret)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := r.client().Do(req)
	if err != nil {
		return fmt.Errorf("razorpay %s: %w", path, err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("razorpay %s: %w", path, err)
	}
	switch {
	case resp.StatusCode == http.StatusUnauthorized:
		return ErrBadKeys
	case resp.StatusCode == http.StatusNotFound:
		return ErrNotPayment
	case resp.StatusCode >= 400 && resp.StatusCode < 500:
		return fmt.Errorf("%w: %s", ErrRefused, describe(raw))
	case resp.StatusCode >= 300:
		return fmt.Errorf("razorpay %s: status %d", path, resp.StatusCode)
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("razorpay %s: %w", path, err)
	}
	return nil
}

// describe is Razorpay's own error description, cut short, for the log. It never holds a key.
func describe(raw []byte) string {
	var e struct {
		Error struct {
			Description string `json:"description"`
		} `json:"error"`
	}
	if json.Unmarshal(raw, &e) != nil || e.Error.Description == "" {
		return "no description"
	}
	d := e.Error.Description
	if len(d) > 200 {
		d = d[:200]
	}
	return d
}

// CreateOrder asks Razorpay for an order of exactly this many paise. Receipt is our order number.
func (r *Razorpay) CreateOrder(ctx context.Context, receipt string, amountPaise int64, orderID string) (string, error) {
	var out struct {
		ID string `json:"id"`
	}
	err := r.call(ctx, http.MethodPost, "/orders", map[string]any{
		"amount": amountPaise, "currency": "INR", "receipt": receipt,
		"notes": map[string]string{"order_id": orderID},
	}, &out)
	if err != nil {
		return "", err
	}
	if out.ID == "" {
		return "", errors.New("razorpay orders: no id in the answer")
	}
	return out.ID, nil
}

// FetchPayment reads a payment back from Razorpay.
func (r *Razorpay) FetchPayment(ctx context.Context, paymentID string) (Payment, error) {
	var p Payment
	err := r.call(ctx, http.MethodGet, "/payments/"+url.PathEscape(paymentID), nil, &p)
	return p, err
}

// Capture takes the money of an authorised payment, for an account that does not capture by itself.
func (r *Razorpay) Capture(ctx context.Context, paymentID string, amountPaise int64) (Payment, error) {
	var p Payment
	err := r.call(ctx, http.MethodPost, "/payments/"+url.PathEscape(paymentID)+"/capture",
		map[string]any{"amount": amountPaise, "currency": "INR"}, &p)
	return p, err
}

// RefundPayment refunds this many paise of a captured payment. Receipt names our refund row.
func (r *Razorpay) RefundPayment(ctx context.Context, paymentID string, amountPaise int64, receipt string) (Refund, error) {
	var out Refund
	err := r.call(ctx, http.MethodPost, "/payments/"+url.PathEscape(paymentID)+"/refund",
		map[string]any{"amount": amountPaise, "receipt": receipt}, &out)
	return out, err
}

// FindRefund looks among a payment's refunds for the one sent with this receipt (the store's refund row id), so a
// refund sent again after a lost answer is found rather than made twice.
func (r *Razorpay) FindRefund(ctx context.Context, paymentID, receipt string) (Refund, bool, error) {
	var out struct {
		Items []Refund `json:"items"`
	}
	if err := r.call(ctx, http.MethodGet, "/payments/"+url.PathEscape(paymentID)+"/refunds?count=100", nil, &out); err != nil {
		return Refund{}, false, err
	}
	for _, f := range out.Items {
		if f.Receipt == receipt && f.Status != "failed" {
			return f, true, nil
		}
	}
	return Refund{}, false, nil
}

// sign is the lowercase hex HMAC-SHA256 of message.
func sign(secret, message string) string {
	m := hmac.New(sha256.New, []byte(secret))
	m.Write([]byte(message))
	return hex.EncodeToString(m.Sum(nil))
}

// VerifyReturn checks the signature Razorpay's window hands back after a payment: HMAC of "order_id|payment_id"
// with the key secret.
func (r *Razorpay) VerifyReturn(orderID, paymentID, signature string) bool {
	if r.KeySecret == "" || orderID == "" || paymentID == "" || signature == "" {
		return false
	}
	return hmac.Equal([]byte(sign(r.KeySecret, orderID+"|"+paymentID)), []byte(strings.ToLower(signature)))
}

// WebhookEvent is what checkout needs from one webhook.
type WebhookEvent struct {
	// Kind is payment.captured, payment.failed, refund.processed, refund.failed or another we ignore.
	Kind    string
	Payment Payment
	Refund  Refund
}

// ParseWebhook checks the signature over the raw body first and only then reads it.
func (r *Razorpay) ParseWebhook(body []byte, signature string) (WebhookEvent, error) {
	if r.WebhookSecret == "" || signature == "" ||
		!hmac.Equal([]byte(sign(r.WebhookSecret, string(body))), []byte(strings.ToLower(signature))) {
		return WebhookEvent{}, ErrBadSignal
	}
	var raw struct {
		Event   string `json:"event"`
		Payload struct {
			Payment struct {
				Entity Payment `json:"entity"`
			} `json:"payment"`
			Refund struct {
				Entity Refund `json:"entity"`
			} `json:"refund"`
		} `json:"payload"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return WebhookEvent{}, fmt.Errorf("razorpay webhook: %w", err)
	}
	return WebhookEvent{Kind: raw.Event, Payment: raw.Payload.Payment.Entity, Refund: raw.Payload.Refund.Entity}, nil
}
