package account

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// Database tests for the guarded account functions of migration 00008, on the shared Neon dev branch. Off unless
// NORAVE_DB_TESTS=1. DATABASE_URL is the store's login (store_api), PEER_DATABASE_URL is Mission Control's
// (mc_api). Every person made here has an email starting test-acct- at account.invalid and is removed afterwards.

type dbRig struct {
	pool  *pgxpool.Pool
	peer  *pgx.Conn
	store PGStore
	tag   string
}

func newDBRig(t *testing.T) *dbRig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("set NORAVE_DB_TESTS=1 to run database tests")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	ctx := context.Background()
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-account-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	peer, err := pgx.Connect(ctx, os.Getenv("PEER_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = peer.Close(context.Background()) })
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	r := &dbRig{pool: pool, peer: peer, store: PGStore{Pool: pool}, tag: "test-acct-" + hex.EncodeToString(b)}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM commerce.customers WHERE email::text LIKE $1`, r.tag+"%")
	})
	return r
}

// email is a test address at account.invalid, not example.invalid: the Notify me tests clear those.
func (r *dbRig) email(n string) string { return r.tag + "-" + n + "@account.invalid" }

func (r *dbRig) token(t *testing.T) (string, []byte) {
	t.Helper()
	tok, err := randomToken()
	if err != nil {
		t.Fatal(err)
	}
	return tok, HashToken(tok)
}

func (r *dbRig) signIn(t *testing.T, subject, email string, fresh bool) (SignedIn, string) {
	t.Helper()
	tok, h := r.token(t)
	got, err := r.store.SignInGoogle(context.Background(), SignIn{Subject: r.tag + subject, Email: email, Name: "Test Shopper",
		TokenHash: h, Device: "Mac, Safari", Fresh: fresh})
	if err != nil {
		t.Fatalf("sign in %s: %v", subject, err)
	}
	return got, tok
}

func refused(err error) bool {
	var pe *pgconn.PgError
	return errors.As(err, &pe) && pe.Code == "42501"
}

func TestDBSignInMakesOnePersonAndFindsThemAgain(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	first, tok := r.signIn(t, "a", r.email("a"), false)
	if !first.IsNew || first.Linked {
		t.Fatalf("first = %+v", first)
	}
	again, _ := r.signIn(t, "a", strings.ToUpper(r.email("a")), false)
	if again.IsNew || again.CustomerID != first.CustomerID {
		t.Fatalf("second sign in = %+v, want the same person", again)
	}
	ses, err := r.store.SessionShopper(ctx, HashToken(tok))
	if err != nil || ses.CustomerID != first.CustomerID {
		t.Fatalf("session = %+v, %v", ses, err)
	}
	me, err := r.store.Shopper(ctx, first.CustomerID)
	if err != nil || me.Name != "Test Shopper" || me.SignedUpAt == nil {
		t.Fatalf("shopper = %+v, %v", me, err)
	}
	var signIns int
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.sign_ins WHERE customer_id = $1`, first.CustomerID).Scan(&signIns); err != nil || signIns != 2 {
		t.Fatalf("sign ins Mission Control sees = %d, %v", signIns, err)
	}
}

func TestDBSignInLinksANotifyMePersonAndEndsTheirTokens(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	var id string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (email, contact_ok) VALUES ($1, true) RETURNING id::text`, r.email("n")).Scan(&id); err != nil {
		t.Fatal(err)
	}
	_, h := r.token(t)
	if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.customer_tokens (token_hash, customer_id, expires_at) VALUES ($1, $2, now() + interval '1 day')`, h, id); err != nil {
		t.Fatal(err)
	}
	got, _ := r.signIn(t, "n", strings.ToUpper(r.email("n")), false)
	if got.CustomerID != id || !got.Linked || got.IsNew {
		t.Fatalf("sign in = %+v, want the Notify me person %s linked", got, id)
	}
	var tokens int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM commerce.customer_tokens WHERE customer_id = $1`, id).Scan(&tokens); err != nil || tokens != 0 {
		t.Fatalf("one tap tokens left = %d, %v", tokens, err)
	}
	// Another Google account with the same email cannot take that person over.
	_, h2 := r.token(t)
	_, err := r.store.SignInGoogle(ctx, SignIn{Subject: r.tag + "other", Email: r.email("n"), TokenHash: h2, Device: "Mac"})
	if !errors.Is(err, ErrEmailTaken) {
		t.Fatalf("a second Google account with the email = %v, want ErrEmailTaken", err)
	}
}

func TestDBBlockFromMissionControl(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	got, tok := r.signIn(t, "b", r.email("b"), false)
	var changed bool
	if err := r.peer.QueryRow(ctx, `SELECT commerce.mc_set_sign_in_blocked($1, true)`, got.CustomerID).Scan(&changed); err != nil || !changed {
		t.Fatalf("block = %v, %v", changed, err)
	}
	if _, err := r.store.SessionShopper(ctx, HashToken(tok)); !errors.Is(err, errNoSession) {
		t.Fatalf("a blocked person's session = %v, want none", err)
	}
	_, h := r.token(t)
	if _, err := r.store.SignInGoogle(ctx, SignIn{Subject: r.tag + "b", Email: r.email("b"), TokenHash: h, Device: "Mac"}); !errors.Is(err, ErrBlocked) {
		t.Fatalf("sign in while blocked = %v", err)
	}
	if err := r.peer.QueryRow(ctx, `SELECT commerce.mc_set_sign_in_blocked($1, false)`, got.CustomerID).Scan(&changed); err != nil || !changed {
		t.Fatalf("unblock = %v, %v", changed, err)
	}
	r.signIn(t, "b", r.email("b"), false)
	var ended int
	if err := r.peer.QueryRow(ctx, `SELECT commerce.mc_end_shopper_sessions($1)`, got.CustomerID).Scan(&ended); err != nil || ended != 1 {
		t.Fatalf("sign out everywhere from Mission Control = %d, %v", ended, err)
	}
}

func TestDBWhoMayReadWhat(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	got, _ := r.signIn(t, "w", r.email("w"), false)
	for _, q := range []string{
		`SELECT count(*) FROM commerce.shopper_sessions`,
		`SELECT count(*) FROM commerce.customer_identities`,
		`SELECT count(*) FROM commerce.auth_flows`,
		`SELECT count(*) FROM commerce.sign_ins`,
	} {
		var n int
		if err := r.pool.QueryRow(ctx, q).Scan(&n); !refused(err) {
			t.Errorf("the store's login ran %q: err %v, want permission denied", q, err)
		}
	}
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customers SET sign_in_blocked_at = NULL WHERE id = $1`, got.CustomerID); !refused(err) {
		t.Errorf("the store's login changed a block: %v", err)
	}
	if _, err := r.pool.Exec(ctx, `SELECT commerce.mc_set_sign_in_blocked($1, false)`, got.CustomerID); !refused(err) {
		t.Errorf("the store's login ran Mission Control's block: %v", err)
	}
	for _, q := range []string{
		`SELECT token_hash FROM commerce.shopper_sessions LIMIT 1`,
		`SELECT subject FROM commerce.customer_identities LIMIT 1`,
		`SELECT count(*) FROM commerce.auth_flows`,
	} {
		if _, err := r.peer.Exec(ctx, q); !refused(err) {
			t.Errorf("Mission Control ran %q: err %v, want permission denied", q, err)
		}
	}
	var device string
	if err := r.peer.QueryRow(ctx, `SELECT device FROM commerce.shopper_sessions WHERE customer_id = $1`, got.CustomerID).Scan(&device); err != nil || device != "Mac, Safari" {
		t.Errorf("Mission Control reading the device = %q, %v", device, err)
	}
	if _, err := r.peer.Exec(ctx, `SELECT commerce.session_shopper('\x00'::bytea)`); !refused(err) {
		t.Errorf("Mission Control read a session by token: %v", err)
	}
}

func TestDBFlowIsTakenOnce(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	_, h := r.token(t)
	f := Flow{State: strings.Repeat("s", 43), Nonce: strings.Repeat("n", 43), Verifier: strings.Repeat("v", 43), Next: "/products/x"}
	if err := r.store.PutAuthFlow(ctx, h, f); err != nil {
		t.Fatal(err)
	}
	got, err := r.store.TakeAuthFlow(ctx, h)
	if err != nil || got != f {
		t.Fatalf("take = %+v, %v", got, err)
	}
	if _, err := r.store.TakeAuthFlow(ctx, h); !errors.Is(err, errNoSuchFlow) {
		t.Fatalf("second take = %v", err)
	}
	if err := r.store.PutAuthFlow(ctx, h, Flow{State: f.State, Nonce: f.Nonce, Verifier: f.Verifier, Next: "https://elsewhere.example"}); err == nil {
		t.Fatal("a flow going to another site was kept")
	}
}

func TestDBDevicesAndSignOutStayWithTheirOwner(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	a, tokA1 := r.signIn(t, "d", r.email("d"), false)
	_, tokA2 := r.signIn(t, "d", r.email("d"), false)
	_, tokB := r.signIn(t, "e", r.email("e"), false)
	list, err := r.store.Devices(ctx, HashToken(tokA1))
	if err != nil || len(list) != 2 {
		t.Fatalf("devices = %+v, %v", list, err)
	}
	var other string
	for _, d := range list {
		if !d.Current {
			other = d.ID
		}
	}
	// Someone else's token cannot end this person's devices.
	if n, err := r.store.SignOut(ctx, HashToken(tokB), other, false); err != nil || n != 0 {
		t.Fatalf("another person's sign out = %d, %v", n, err)
	}
	if n, err := r.store.SignOut(ctx, HashToken(tokA1), other, false); err != nil || n != 1 {
		t.Fatalf("signing out the other device = %d, %v", n, err)
	}
	if _, err := r.store.SessionShopper(ctx, HashToken(tokA2)); !errors.Is(err, errNoSession) {
		t.Fatalf("the other device is still signed in: %v", err)
	}
	long := strings.Repeat("x", 120)
	if ok, err := r.store.Update(ctx, HashToken(tokA1), &long, nil); err != nil || !ok {
		t.Fatalf("update = %v, %v", ok, err)
	}
	after, _ := r.store.Shopper(ctx, a.CustomerID)
	if len(after.Name) != 80 {
		t.Fatalf("name = %q, want cut to 80", after.Name)
	}
}

func TestDBDeleteAsksForAFreshSignIn(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	old, tok := r.signIn(t, "x", r.email("x"), false)
	if res, err := r.store.Delete(ctx, HashToken(tok)); err != nil || res != "not_fresh" {
		t.Fatalf("delete without a fresh sign in = %q, %v", res, err)
	}
	_, fresh := r.signIn(t, "x", r.email("x"), true)
	if res, err := r.store.Delete(ctx, HashToken(fresh)); err != nil || res != "deleted" {
		t.Fatalf("delete = %q, %v", res, err)
	}
	if _, err := r.store.Shopper(ctx, old.CustomerID); !errors.Is(err, errNoSuchPerson) {
		t.Fatalf("the person is still there: %v", err)
	}
	var left int
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.customer_identities WHERE customer_id = $1`, old.CustomerID).Scan(&left); err != nil || left != 0 {
		t.Fatalf("Google sign ins left = %d, %v", left, err)
	}
}
