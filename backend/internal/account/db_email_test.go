package account

import (
	"context"
	"testing"
)

// Database tests for migration 00009 (email codes, passwords, the photo), on the shared Neon dev branch, off unless
// NORAVE_DB_TESTS=1. People are removed afterwards as in db_test.go. The codes and attempts they leave cannot be
// removed by the store's login (that is the point); they run out in 10 minutes and the hourly job clears them within
// a day.

// putCode keeps a code for the email and returns the flow secret.
func (r *dbRig) putCode(t *testing.T, email, code string) (string, bool) {
	t.Helper()
	secret, h := r.token(t)
	send, err := r.store.PutEmailCode(context.Background(), h, email, CodeHash(secret, code), "/collections/hats", "net-a")
	if err != nil {
		t.Fatal(err)
	}
	return secret, send
}

func (r *dbRig) codeSignIn(t *testing.T, secret, code string) (CodeSignedIn, string) {
	t.Helper()
	tok, th := r.token(t)
	got, err := r.store.SignInEmailCode(context.Background(), CodeSignIn{SecretHash: HashToken(secret),
		CodeHash: CodeHash(secret, code), TokenHash: th, Device: "iPhone, Safari"})
	if err != nil {
		t.Fatal(err)
	}
	return got, tok
}

func TestDBCodeSignUpThenTheSamePerson(t *testing.T) {
	r := newDBRig(t)
	email := r.email("code")
	secret, send := r.putCode(t, email, "123456")
	if !send {
		t.Fatal("the first code was not sent")
	}
	got, tok := r.codeSignIn(t, secret, "123456")
	if got.Result != "ok" || !got.IsNew || got.HasPassword || got.Next != "/collections/hats" {
		t.Fatalf("first = %+v", got)
	}
	ses, err := r.store.SessionShopper(context.Background(), HashToken(tok))
	if err != nil || ses.CustomerID != got.CustomerID {
		t.Fatalf("session = %+v, %v", ses, err)
	}
	// Used once.
	if again, _ := r.codeSignIn(t, secret, "123456"); again.Result != "expired" {
		t.Fatalf("second use = %+v", again)
	}
	secret2, _ := r.putCode(t, email, "654321")
	second, _ := r.codeSignIn(t, secret2, "654321")
	if second.Result != "ok" || second.IsNew || second.CustomerID != got.CustomerID {
		t.Fatalf("second sign in = %+v", second)
	}
}

func TestDBCodeWrongTriesAndHourlyLimit(t *testing.T) {
	r := newDBRig(t)
	email := r.email("tries")
	secret, _ := r.putCode(t, email, "111111")
	for i := 1; i <= 4; i++ {
		if got, _ := r.codeSignIn(t, secret, "999999"); got.Result != "wrong" {
			t.Fatalf("try %d = %+v", i, got)
		}
	}
	if got, _ := r.codeSignIn(t, secret, "999999"); got.Result != "expired" {
		t.Fatalf("fifth wrong = %+v", got)
	}
	if got, _ := r.codeSignIn(t, secret, "111111"); got.Result != "expired" {
		t.Fatalf("right code after five wrong = %+v", got)
	}
	// Three codes an hour per email from one network: the first above was one.
	_, s2 := r.putCode(t, email, "222222")
	_, s3 := r.putCode(t, email, "333333")
	_, s4 := r.putCode(t, email, "444444")
	if !s2 || !s3 || s4 {
		t.Fatalf("sends = %v %v %v, want true true false", s2, s3, s4)
	}
	// The owner's own network still gets one.
	other, h := r.token(t)
	if send, err := r.store.PutEmailCode(context.Background(), h, email, CodeHash(other, "555555"), "/", "net-b"); err != nil || !send {
		t.Fatalf("another network = %v, %v", send, err)
	}
	// A code whose email failed is taken back: it no longer works and no longer counts.
	if err := r.store.DropEmailCode(context.Background(), h); err != nil {
		t.Fatal(err)
	}
	if got, _ := r.codeSignIn(t, other, "555555"); got.Result != "expired" {
		t.Fatalf("a dropped code = %+v", got)
	}
	if _, again := r.putCode(t, email, "666666"); again {
		t.Fatal("net-a got a fourth code")
	}
}

func TestDBCodeAndGoogleReachOneAccount(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	email := r.email("both")
	secret, _ := r.putCode(t, email, "123456")
	byCode, _ := r.codeSignIn(t, secret, "123456")
	var before string
	if err := r.pool.QueryRow(ctx, `SELECT signed_up_at::text FROM commerce.customers WHERE id = $1`, uid(byCode.CustomerID)).Scan(&before); err != nil {
		t.Fatal(err)
	}
	tok, h := r.token(t)
	_ = tok
	byGoogle, err := r.store.SignInGoogle(ctx, SignIn{Subject: r.tag + "both", Email: email, Name: "Test Shopper",
		Photo: "https://lh3.googleusercontent.com/a/test=s96-c", TokenHash: h, Device: "Mac, Chrome"})
	if err != nil {
		t.Fatalf("Google after a code: %v", err)
	}
	if byGoogle.CustomerID != byCode.CustomerID || byGoogle.IsNew {
		t.Fatalf("Google = %+v, code person %s", byGoogle, byCode.CustomerID)
	}
	var after, photo string
	if err := r.pool.QueryRow(ctx, `SELECT signed_up_at::text, coalesce(photo_url, '') FROM commerce.customers WHERE id = $1`,
		uid(byCode.CustomerID)).Scan(&after, &photo); err != nil {
		t.Fatal(err)
	}
	if after != before {
		t.Fatalf("signing in with Google changed the sign up day: %s to %s", before, after)
	}
	if photo != "https://lh3.googleusercontent.com/a/test=s96-c" {
		t.Fatalf("photo %q", photo)
	}
	// And a code after Google reaches the same person too.
	s2, _ := r.putCode(t, email, "777777")
	again, _ := r.codeSignIn(t, s2, "777777")
	if again.CustomerID != byCode.CustomerID {
		t.Fatalf("code after Google = %+v", again)
	}
}

func TestDBPasswordNeedsAFreshProofAndSignsOthersOut(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	email := r.email("pw")
	secret, _ := r.putCode(t, email, "123456")
	_, phone := r.codeSignIn(t, secret, "123456")
	s2, _ := r.putCode(t, email, "234567")
	_, laptop := r.codeSignIn(t, s2, "234567")
	hash, err := HashPassword("boots and a felt hat")
	if err != nil {
		t.Fatal(err)
	}
	if got, err := r.store.SetPassword(ctx, HashToken(laptop), hash); err != nil || got != "set" {
		t.Fatalf("set = %q, %v", got, err)
	}
	// The other device is signed out.
	if _, err := r.store.SessionShopper(ctx, HashToken(phone)); err == nil {
		t.Fatal("the phone is still signed in after the password was set")
	}
	look, err := r.store.PasswordTry(ctx, email, "net-a")
	if err != nil || look.Hash != hash || look.RecentTries != 0 {
		t.Fatalf("first try = %+v, %v", look, err)
	}
	// A password sign in opens a session that is not a proof: it cannot change the password.
	_, th := r.token(t)
	if got, err := r.store.SignInPassword(ctx, PasswordSignInRow{Email: email, Hash: hash, TokenHash: th, Device: "Mac, Chrome"}); err != nil || got != "ok" {
		t.Fatalf("password sign in = %q, %v", got, err)
	}
	if got, _ := r.store.SetPassword(ctx, th, hash); got != "not_fresh" {
		t.Fatalf("change after a password sign in = %q", got)
	}
	st, err := r.store.SignInState(ctx, th)
	if err != nil || !st.HasPassword || st.CanSetPassword {
		t.Fatalf("state = %+v, %v", st, err)
	}
	// A hash that is no longer the person's refuses.
	if got, _ := r.store.SignInPassword(ctx, PasswordSignInRow{Email: email, Hash: "$argon2id$stale", TokenHash: th, Device: "x"}); got != "changed" {
		t.Fatalf("stale hash = %q", got)
	}
	// Every try is counted per email, account or not, before the check.
	if look, _ := r.store.PasswordTry(ctx, email, "net-a"); look.RecentTries != 1 {
		t.Fatalf("tries before the second = %d", look.RecentTries)
	}
	if look, _ := r.store.PasswordTry(ctx, r.email("nobody"), "net-a"); look.Hash != "" || look.RecentTries != 0 {
		t.Fatalf("an email with no account = %+v", look)
	}
}

func TestDBCodeRefusesABlockedPerson(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	email := r.email("blocked")
	secret, _ := r.putCode(t, email, "123456")
	first, _ := r.codeSignIn(t, secret, "123456")
	if _, err := r.peer.Exec(ctx, `SELECT commerce.mc_set_sign_in_blocked($1, true)`, uid(first.CustomerID)); err != nil {
		t.Fatal(err)
	}
	s2, _ := r.putCode(t, email, "234567")
	if got, _ := r.codeSignIn(t, s2, "234567"); got.Result != "blocked" {
		t.Fatalf("blocked = %+v", got)
	}
}

func TestDBNobodyReadsCodesOrPasswords(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	for _, q := range []string{
		`SELECT count(*) FROM commerce.email_codes`,
		`SELECT count(*) FROM commerce.auth_attempts`,
		`SELECT count(*) FROM commerce.customer_passwords`,
		`SELECT commerce.account_for_email('x@account.invalid', NULL, NULL)`,
	} {
		var n any
		if err := r.pool.QueryRow(ctx, q).Scan(&n); !refused(err) {
			t.Errorf("the store's login ran %q: %v", q, err)
		}
	}
	for _, q := range []string{
		`SELECT count(*) FROM commerce.email_codes`,
		`SELECT count(*) FROM commerce.auth_attempts`,
		`SELECT hash FROM commerce.customer_passwords LIMIT 1`,
	} {
		var n any
		if err := r.peer.QueryRow(ctx, q).Scan(&n); !refused(err) {
			t.Errorf("Mission Control's login ran %q: %v", q, err)
		}
	}
	var n int
	if err := r.peer.QueryRow(ctx, `SELECT count(customer_id) FROM commerce.customer_passwords`).Scan(&n); err != nil {
		t.Errorf("Mission Control cannot see who has a password: %v", err)
	}
}
