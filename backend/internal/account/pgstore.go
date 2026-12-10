package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// PGStore is the Store on Postgres: every call goes through a guarded function of migration 00008.
type PGStore struct{ Pool *pgxpool.Pool }

func (s PGStore) q() *dbq.Queries { return dbq.New(s.Pool) }

func uid(s string) pgtype.UUID {
	u, _ := visits.ParseUUID(s)
	return u
}

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func timeOf(t pgtype.Timestamptz) time.Time {
	if !t.Valid {
		return time.Time{}
	}
	return t.Time
}

// PutAuthFlow keeps a sign in flow for 10 minutes.
func (s PGStore) PutAuthFlow(ctx context.Context, secretHash []byte, f Flow) error {
	return s.q().PutAuthFlow(ctx, dbq.PutAuthFlowParams{SecretHash: secretHash, State: f.State, Nonce: f.Nonce,
		Verifier: f.Verifier, NextPath: f.Next})
}

// TakeAuthFlow takes a flow once.
func (s PGStore) TakeAuthFlow(ctx context.Context, secretHash []byte) (Flow, error) {
	r, err := s.q().TakeAuthFlow(ctx, secretHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Flow{}, errNoSuchFlow
	}
	if err != nil {
		return Flow{}, err
	}
	return Flow{State: r.State, Nonce: r.Nonce, Verifier: r.Verifier, Next: r.NextPath}, nil
}

// SignInGoogle signs the person in, turning the function's refusals into ErrBlocked and ErrEmailTaken.
func (s PGStore) SignInGoogle(ctx context.Context, in SignIn) (SignedIn, error) {
	p := dbq.SignInGoogleParams{Subject: in.Subject, Email: in.Email, Name: in.Name, TokenHash: in.TokenHash,
		OldHash: in.OldHash, Device: in.Device}
	if in.Photo != "" {
		p.Photo = &in.Photo
	}
	if in.Visit != "" {
		p.VisitID = uid(in.Visit)
	}
	r, err := s.q().SignInGoogle(ctx, p)
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) {
			switch pe.Message {
			case "SIGN_IN_BLOCKED":
				return SignedIn{}, ErrBlocked
			case "EMAIL_TAKEN":
				return SignedIn{}, ErrEmailTaken
			}
			// Two people's first sign ins with one email at the very same moment: the second finds it taken.
			if pe.Code == "23505" && pe.ConstraintName == "customers_email_key" {
				return SignedIn{}, ErrEmailTaken
			}
		}
		return SignedIn{}, fmt.Errorf("sign in: %w", err)
	}
	return SignedIn{CustomerID: visits.FormatUUID(r.CustomerID), IsNew: r.IsNew, Linked: r.Linked}, nil
}

// SessionShopper is the live session behind a token hash.
func (s PGStore) SessionShopper(ctx context.Context, tokenHash []byte) (Session, error) {
	r, err := s.q().SessionShopper(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, errNoSession
	}
	if err != nil {
		return Session{}, err
	}
	return Session{CustomerID: visits.FormatUUID(r.CustomerID), SessionID: visits.FormatUUID(r.SessionID)}, nil
}

// Shopper is the person's details for the account page.
func (s PGStore) Shopper(ctx context.Context, customerID string) (Shopper, error) {
	r, err := s.q().GetShopper(ctx, uid(customerID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Shopper{}, errNoSuchPerson
	}
	if err != nil {
		return Shopper{}, fmt.Errorf("read the shopper: %w", err)
	}
	out := Shopper{Name: r.Name, Email: r.Email, BatchEmails: r.ContactOk, OffersEmails: r.OffersOk, ReviewEmails: r.ReviewsOk, Photo: r.Photo}
	if r.SignedUpAt.Valid {
		t := r.SignedUpAt.Time
		out.SignedUpAt = &t
	}
	return out, nil
}

// Lists reads the person's Notify me lists.
func (s PGStore) Lists(ctx context.Context, customerID string) ([]ListJoin, error) {
	rows, err := s.q().ShopperLists(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read lists: %w", err)
	}
	out := make([]ListJoin, 0, len(rows))
	for _, r := range rows {
		out = append(out, ListJoin{ID: visits.FormatUUID(r.ID), Kind: r.ListKind, Slug: r.Slug, Name: r.Name, JoinedAt: timeOf(r.JoinedAt)})
	}
	return out, nil
}

// Leave removes one of the person's joins.
func (s PGStore) Leave(ctx context.Context, customerID, joinID string) (bool, error) {
	n, err := s.q().LeaveList(ctx, dbq.LeaveListParams{ID: uid(joinID), CustomerID: uid(customerID)})
	if err != nil {
		return false, fmt.Errorf("leave list: %w", err)
	}
	return n == 1, nil
}

// Devices lists the shopper's live sessions.
func (s PGStore) Devices(ctx context.Context, tokenHash []byte) ([]Device, error) {
	rows, err := s.q().ShopperDevices(ctx, tokenHash)
	if err != nil {
		return nil, fmt.Errorf("read devices: %w", err)
	}
	out := make([]Device, 0, len(rows))
	for _, r := range rows {
		out = append(out, Device{ID: visits.FormatUUID(r.ID), Name: r.Device, SignedInAt: timeOf(r.CreatedAt),
			LastSeenAt: timeOf(r.LastSeenAt), Current: r.Current})
	}
	return out, nil
}

// SignOut ends sessions and says how many.
func (s PGStore) SignOut(ctx context.Context, tokenHash []byte, sessionID string, all bool) (int, error) {
	p := dbq.SignOutParams{TokenHash: tokenHash, AllDevices: all}
	if sessionID != "" {
		p.SessionID = uid(sessionID)
	}
	n, err := s.q().SignOut(ctx, p)
	return int(n), err
}

// Update changes the name and a message choice, recording the choice with its place and words when it changed.
func (s PGStore) Update(ctx context.Context, tokenHash []byte, name *string, c Choice) (bool, error) {
	p := dbq.UpdateShopperParams{TokenHash: tokenHash, Name: name, ContactOk: c.Batches, OffersOk: c.Offers, ReviewsOk: c.Reviews}
	if c.Batches != nil || c.Offers != nil || c.Reviews != nil {
		p.Place, p.Words = &c.Place, &c.Words
	}
	return s.q().UpdateShopper(ctx, p)
}

// Delete removes the account and says how it went.
func (s PGStore) Delete(ctx context.Context, tokenHash []byte, email string) (string, error) {
	return s.q().DeleteShopper(ctx, dbq.DeleteShopperParams{TokenHash: tokenHash, Email: email})
}

// VisitKnown says whether the store counted this visit.
func (s PGStore) VisitKnown(ctx context.Context, visit string) (bool, error) {
	return s.q().VisitKnown(ctx, uid(visit))
}

// AddEvent writes an account event on the visit, as the bag does. It never holds a name or an email.
func (s PGStore) AddEvent(ctx context.Context, visit, name, path string, at time.Time) error {
	details := map[string]any{}
	if m := methodOf(name); m != "" {
		details["method"] = m
	}
	props, err := json.Marshal(details)
	if err != nil {
		return fmt.Errorf("event details: %w", err)
	}
	q := s.q()
	if err := q.InsertVisitEvent(ctx, dbq.InsertVisitEventParams{VisitID: uid(visit), Name: name, Path: &path,
		Props: props, OccurredAt: ts(at)}); err != nil {
		return fmt.Errorf("save %s event: %w", name, err)
	}
	if err := q.TouchVisit(ctx, dbq.TouchVisitParams{ID: uid(visit), LastAt: ts(at)}); err != nil {
		return fmt.Errorf("update visit: %w", err)
	}
	return nil
}

// ClearEnded is the hourly job's part: ended sessions and sign in flows that never came back.
func ClearEnded(ctx context.Context, q interface {
	ClearEndedSignIns(ctx context.Context) (int32, error)
}) (int, error) {
	n, err := q.ClearEndedSignIns(ctx)
	if err != nil {
		return 0, fmt.Errorf("clear ended sign ins: %w", err)
	}
	return int(n), nil
}

// PutEmailCode keeps a sign in code; false when the hourly limits for the email are reached (send nothing).
func (s PGStore) PutEmailCode(ctx context.Context, secretHash []byte, email string, codeHash []byte, next, network string) (bool, error) {
	return s.q().PutEmailCode(ctx, dbq.PutEmailCodeParams{SecretHash: secretHash, Email: email, CodeHash: codeHash, NextPath: next, Network: network})
}

// DropEmailCode takes back a code whose email could not be sent, so it does not count towards the limits.
func (s PGStore) DropEmailCode(ctx context.Context, secretHash []byte) error {
	return s.q().DropEmailCode(ctx, secretHash)
}

// SignInEmailCode signs in with a code: ok, wrong, expired or blocked.
func (s PGStore) SignInEmailCode(ctx context.Context, in CodeSignIn) (CodeSignedIn, error) {
	p := dbq.SignInEmailCodeParams{SecretHash: in.SecretHash, CodeHash: in.CodeHash, TokenHash: in.TokenHash,
		OldHash: in.OldHash, Device: in.Device}
	if in.Visit != "" {
		p.VisitID = uid(in.Visit)
	}
	r, err := s.q().SignInEmailCode(ctx, p)
	if err != nil {
		return CodeSignedIn{}, err
	}
	out := CodeSignedIn{Result: r.Result, IsNew: r.IsNew, Next: r.NextPath, HasPassword: r.HasPassword}
	if r.CustomerID.Valid {
		out.CustomerID = visits.FormatUUID(r.CustomerID)
	}
	return out, nil
}

// PasswordTry counts one password try for the email and reads its hash ("" when none) and the tries before it.
func (s PGStore) PasswordTry(ctx context.Context, email, network string) (PasswordLook, error) {
	r, err := s.q().PasswordTry(ctx, dbq.PasswordTryParams{Email: email, Network: network})
	if err != nil {
		return PasswordLook{}, err
	}
	return PasswordLook{Hash: r.Hash, RecentTries: int(r.RecentTries)}, nil
}

// SignInPassword signs in with a checked password: ok, changed or blocked.
func (s PGStore) SignInPassword(ctx context.Context, in PasswordSignInRow) (string, error) {
	p := dbq.SignInPasswordParams{Email: in.Email, Hash: in.Hash, TokenHash: in.TokenHash, OldHash: in.OldHash, Device: in.Device}
	if in.Visit != "" {
		p.VisitID = uid(in.Visit)
	}
	return s.q().SignInPassword(ctx, p)
}

// SetPassword sets the password: set, not_signed_in or not_fresh.
func (s PGStore) SetPassword(ctx context.Context, tokenHash []byte, hash string) (string, error) {
	return s.q().SetPassword(ctx, dbq.SetPasswordParams{TokenHash: tokenHash, Hash: hash})
}

// SignInState says whether a password is set and whether this browser may set one now.
func (s PGStore) SignInState(ctx context.Context, tokenHash []byte) (SignInState, error) {
	r, err := s.q().SignInState(ctx, tokenHash)
	if err != nil {
		return SignInState{}, err
	}
	return SignInState{HasPassword: r.HasPassword, CanSetPassword: r.CanSetPassword}, nil
}

// methodOf is how the shopper got in, for a sign in event's details: google, email_code or password. Other account
// events (signing out, deleting, setting a password) carry none.
func methodOf(event string) string {
	switch event {
	case EventSignedUp, EventSignedIn:
		return "google"
	case EventSignedUpCode, EventSignedInCode:
		return "email_code"
	case EventSignedInPassword:
		return "password"
	}
	return ""
}
