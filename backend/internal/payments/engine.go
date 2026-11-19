package payments

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

// The store secrets Mission Control writes for payments.
const (
	SecretEngine        = "payments_engine"
	SecretKeyID         = "razorpay_key_id"         //nolint:gosec // the name of a stored setting, not a credential
	SecretKeySecret     = "razorpay_key_secret"     //nolint:gosec // the name of a stored setting, not a credential
	SecretWebhookSecret = "razorpay_webhook_secret" //nolint:gosec // the name of a stored setting, not a credential
)

// switchMaxAge is how long the payments switch is remembered, so a change reaches checkout quickly.
const switchMaxAge = 30 * time.Second

// Engine names as orders and payments store them.
const (
	EngineSimulator = "simulator"
	EngineRazorpay  = "razorpay"
)

// Secrets is what reading the switch and keys needs (satisfied by *storesecrets.Reader).
type Secrets interface {
	Get(ctx context.Context, name string) (string, error)
	GetWithin(ctx context.Context, name string, maxAge time.Duration) (string, error)
}

// Engine is what checkout uses for one order: the simulator, or Razorpay with its keys. Mode is test or live; only
// Razorpay with live keys is live, everything else is a test order that never counts as money in.
type Engine struct {
	Name     string
	Mode     string
	Razorpay *Razorpay
}

// Live reports whether real money moves.
func (e Engine) Live() bool { return e.Name == EngineRazorpay && e.Mode == "live" }

// Simulator is the engine used when nothing else is set up.
func Simulator() Engine { return Engine{Name: EngineSimulator, Mode: "test"} }

// read is one secret, "" when it is not saved. Every payment setting is read as fresh as the switch, so a switch
// and a key change always agree.
func read(ctx context.Context, s Secrets, name string) (string, error) {
	v, err := s.GetWithin(ctx, name, switchMaxAge)
	if errors.Is(err, storesecrets.ErrNotSet) {
		return "", nil
	}
	if errors.Is(err, storesecrets.ErrUnreadable) {
		// Counted as not saved, so the switch falls back to the test checkout (never to live) and production, where
		// the simulator is off, refuses checkout. Someone must save the keys again from this server's Mission Control.
		slog.ErrorContext(ctx, "A payment setting cannot be opened on this server, it was saved with another key: save it again in Mission Control", "name", name)
		return "", nil
	}
	return strings.TrimSpace(v), err
}

// Keys is Razorpay with the saved keys, nil when the key ID or secret is missing.
func Keys(ctx context.Context, s Secrets) (*Razorpay, error) {
	if s == nil {
		return nil, nil
	}
	id, err := read(ctx, s, SecretKeyID)
	if err != nil {
		return nil, err
	}
	secret, err := read(ctx, s, SecretKeySecret)
	if err != nil {
		return nil, err
	}
	hook, err := read(ctx, s, SecretWebhookSecret)
	if err != nil {
		return nil, err
	}
	if id == "" || secret == "" {
		return nil, nil
	}
	return &Razorpay{KeyID: id, KeySecret: secret, WebhookSecret: hook}, nil
}

// Pick is the engine the switch asks for. A Razorpay position whose saved keys are missing or of the other kind
// falls back to the simulator, never to live. A database problem is an error: checkout then refuses to start.
func Pick(ctx context.Context, s Secrets) (Engine, error) {
	if s == nil {
		return Simulator(), nil
	}
	want, err := read(ctx, s, SecretEngine)
	if err != nil {
		return Engine{}, err
	}
	var mode string
	switch want {
	case "razorpay_test":
		mode = "test"
	case "razorpay_live":
		mode = "live"
	default:
		return Simulator(), nil
	}
	rz, err := Keys(ctx, s)
	if err != nil {
		return Engine{}, err
	}
	if rz == nil || !strings.HasPrefix(rz.KeyID, "rzp_"+mode+"_") {
		return Simulator(), nil
	}
	return Engine{Name: EngineRazorpay, Mode: mode, Razorpay: rz}, nil
}
