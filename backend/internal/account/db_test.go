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
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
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

func (r *dbRig) signIn(t *testing.T, subject, email string) (SignedIn, string) {
	t.Helper()
	tok, h := r.token(t)
	got, err := r.store.SignInGoogle(context.Background(), SignIn{Subject: r.tag + subject, Email: email, Name: "Test Shopper",
		TokenHash: h, Device: "Mac, Safari"})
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
	first, tok := r.signIn(t, "a", r.email("a"))
	if !first.IsNew || first.Linked {
		t.Fatalf("first = %+v", first)
	}
	again, _ := r.signIn(t, "a", strings.ToUpper(r.email("a")))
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
	visitor := "test-acct-visitor-" + r.tag[len("test-acct-"):] + "-abcdef"
	if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.customer_visitors (visitor_id, customer_id) VALUES ($1, $2)`, visitor, id); err != nil {
		t.Fatal(err)
	}
	got, _ := r.signIn(t, "n", strings.ToUpper(r.email("n")))
	var links int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FROM commerce.customer_visitors WHERE customer_id = $1`, id).Scan(&links); err != nil || links != 0 {
		t.Fatalf("device links someone else could have made are still there: %d, %v", links, err)
	}
	// The Notify me person becomes an account here for the first time, so it counts as new (the welcome shows and
	// Live says "signed up"), and it is the same person, linked.
	if got.CustomerID != id || !got.Linked || !got.IsNew {
		t.Fatalf("sign in = %+v, want the Notify me person %s linked as a new account", got, id)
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
	got, tok := r.signIn(t, "b", r.email("b"))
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
	r.signIn(t, "b", r.email("b"))
	var ended int
	if err := r.peer.QueryRow(ctx, `SELECT commerce.mc_end_shopper_sessions($1)`, got.CustomerID).Scan(&ended); err != nil || ended != 1 {
		t.Fatalf("sign out everywhere from Mission Control = %d, %v", ended, err)
	}
}

func TestDBWhoMayReadWhat(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	got, _ := r.signIn(t, "w", r.email("w"))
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
	a, tokA1 := r.signIn(t, "d", r.email("d"))
	_, tokA2 := r.signIn(t, "d", r.email("d"))
	_, tokB := r.signIn(t, "e", r.email("e"))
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
	if ok, err := r.store.Update(ctx, HashToken(tokA1), &long, Choice{}); err != nil || !ok {
		t.Fatalf("update = %v, %v", ok, err)
	}
	after, _ := r.store.Shopper(ctx, a.CustomerID)
	if len(after.Name) != 80 {
		t.Fatalf("name = %q, want cut to 80", after.Name)
	}
}

func TestDBDeleteAsksForTheTypedEmail(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	got, tok := r.signIn(t, "x", r.email("x"))
	if res, err := r.store.Delete(ctx, HashToken(tok), "someone-else@account.invalid"); err != nil || res != "wrong_email" {
		t.Fatalf("delete with another email = %q, %v", res, err)
	}
	// Your sizes (Phase 4) go with the account: through the cascade here, and in delete_shopper for a person with
	// orders, who is anonymised (checked on the function itself, as orders are never deleted from the dev database).
	if err := r.store.SaveSize(ctx, got.CustomerID, "hats", "7 1/4"); err != nil {
		t.Fatalf("save a size: %v", err)
	}
	// Saved pieces (Phase 4, step 4c) go with the account too, the same two ways.
	var live pgtype.UUID
	if err := r.pool.QueryRow(ctx, `SELECT id FROM catalog_public.products_v1 LIMIT 1`).Scan(&live); err == nil {
		if err := r.store.SaveProduct(ctx, got.CustomerID, live); err != nil {
			t.Fatalf("save a piece: %v", err)
		}
		if err := r.store.SaveProduct(ctx, got.CustomerID, live); err != nil {
			t.Fatalf("save the piece again: %v", err)
		}
		if n, err := r.store.CountSaved(ctx, got.CustomerID); err != nil || n != 1 {
			t.Errorf("saving twice = %d rows, %v", n, err)
		}
	}
	var def string
	if err := r.peer.QueryRow(ctx, `SELECT pg_get_functiondef('commerce.delete_shopper(bytea, text)'::regprocedure)`).Scan(&def); err != nil ||
		!strings.Contains(def, "DELETE FROM commerce.customer_sizes") || !strings.Contains(def, "DELETE FROM commerce.saved_pieces") || !strings.Contains(def, "DELETE FROM commerce.reviews") ||
		!strings.Contains(def, "DELETE FROM commerce.review_writes") || !strings.Contains(def, "reviews_ok = false") ||
		!strings.Contains(def, "offers_ok = false") || strings.Count(def, "INSERT INTO commerce.forget_requests") != 2 {
		t.Errorf("delete_shopper does not remove sizes, saved pieces and reviews, end the offers and review request yeses, or note the request both ways: %v", err)
	}
	// A question asked on the contact page with the account's email goes with the account (G4).
	var question pgtype.UUID
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.order_tickets (number, topic, name, email) VALUES ('test-' || gen_random_uuid(), 'question', 'Test', $1) RETURNING id`, r.email("x")).Scan(&question); err != nil {
		t.Fatalf("ask a question: %v", err)
	}
	if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.ticket_messages (ticket_id, author, body) VALUES ($1, 'shopper', 'test')`, question); err != nil {
		t.Fatalf("its message: %v", err)
	}
	var asked time.Time
	if err := r.peer.QueryRow(ctx, `SELECT now()`).Scan(&asked); err != nil {
		t.Fatal(err)
	}
	if res, err := r.store.Delete(ctx, HashToken(tok), "  "+strings.ToUpper(r.email("x"))+" "); err != nil || res != "deleted" {
		t.Fatalf("delete = %q, %v", res, err)
	}
	// Phase 6c: the request is noted, naming nobody, for Mission Control's dot; the store itself cannot read the note.
	var noted int
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.forget_requests WHERE outcome = 'deleted' AND at >= $1`, asked).Scan(&noted); err != nil || noted < 1 {
		t.Errorf("no forget request noted: %d, %v", noted, err)
	}
	var storeReads bool
	if err := r.peer.QueryRow(ctx, `SELECT has_table_privilege('store_api', 'commerce.forget_requests', 'SELECT')`).Scan(&storeReads); err != nil || storeReads {
		t.Errorf("the store can read the forget requests: %v, %v", storeReads, err)
	}
	if _, err := r.store.Shopper(ctx, got.CustomerID); !errors.Is(err, errNoSuchPerson) {
		t.Fatalf("the person is still there: %v", err)
	}
	var left int
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.customer_identities WHERE customer_id = $1`, got.CustomerID).Scan(&left); err != nil || left != 0 {
		t.Fatalf("Google sign ins left = %d, %v", left, err)
	}
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.order_tickets WHERE id = $1`, question).Scan(&left); err != nil || left != 0 {
		t.Errorf("questions left = %d, %v", left, err)
	}
	if sizes, err := r.store.ShopperSizes(ctx, got.CustomerID); err != nil || len(sizes) != 0 {
		t.Fatalf("sizes left = %v, %v", sizes, err)
	}
	if n, err := r.store.CountSaved(ctx, got.CustomerID); err != nil || n != 0 {
		t.Fatalf("saved pieces left = %d, %v", n, err)
	}
	// Mission Control reads saves for the Saved column on Demand.
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.saved_pieces`).Scan(&left); err != nil {
		t.Errorf("Mission Control cannot read saves for Demand: %v", err)
	}
	// Mission Control has no screen for sizes yet, so it cannot read them.
	if err := r.peer.QueryRow(ctx, `SELECT count(*) FROM commerce.customer_sizes`).Scan(&left); err == nil {
		t.Error("Mission Control read the shoppers' sizes")
	}
}

func TestDBAnErasedPersonIsNeverBroughtBack(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	old, _ := r.signIn(t, "z", r.email("z"))
	if _, err := r.pool.Exec(ctx, `UPDATE commerce.customers SET anonymised_at = now(), email = NULL WHERE id = $1`, old.CustomerID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = r.pool.Exec(context.Background(), `DELETE FROM commerce.customers WHERE id = $1`, old.CustomerID)
	})
	again, tok := r.signIn(t, "z", r.email("z"))
	if again.CustomerID == old.CustomerID || !again.IsNew {
		t.Fatalf("sign in after erasure = %+v, want a new person", again)
	}
	var email *string
	if err := r.pool.QueryRow(ctx, `SELECT email::text FROM commerce.customers WHERE id = $1`, old.CustomerID).Scan(&email); err != nil || email != nil {
		t.Fatalf("the erased row got an email back: %v, %v", email, err)
	}
	if _, err := r.store.SessionShopper(ctx, HashToken(tok)); err != nil {
		t.Fatalf("the new person's session = %v", err)
	}
}

func TestDBAnEndedSessionCannotSignOutOtherDevices(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	_, old := r.signIn(t, "o", r.email("o"))
	_, live := r.signIn(t, "o", r.email("o"))
	// Make the first session run out, as the clock would. Only the migrator, which owns the table, may.
	owner, err := pgx.Connect(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = owner.Close(ctx) }()
	if _, err := owner.Exec(ctx, `UPDATE commerce.shopper_sessions SET idle_expires_at = now() - interval '1 minute' WHERE token_hash = $1`, HashToken(old)); err != nil {
		t.Fatal(err)
	}
	if n, err := r.store.SignOut(ctx, HashToken(old), "", true); err != nil || n != 0 {
		t.Fatalf("an ended session signed out everywhere: %d, %v", n, err)
	}
	if _, err := r.store.SessionShopper(ctx, HashToken(live)); err != nil {
		t.Fatalf("the other device was signed out: %v", err)
	}
	if n, err := r.store.SignOut(ctx, HashToken(old), "", false); err != nil || n != 1 {
		t.Fatalf("ending the run out session itself = %d, %v", n, err)
	}
}

func TestDBManySignInsAtOnceMakeOnePerson(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	const n = 12
	errs := make(chan error, n)
	ids := make(chan string, n)
	for range n {
		go func() {
			tok, err := randomToken()
			if err != nil {
				errs <- err
				return
			}
			got, err := r.store.SignInGoogle(ctx, SignIn{Subject: r.tag + "race", Email: r.email("race"), TokenHash: HashToken(tok), Device: "Mac"})
			errs <- err
			ids <- got.CustomerID
		}()
	}
	seen := map[string]bool{}
	for range n {
		if err := <-errs; err != nil {
			t.Errorf("a sign in at the same moment failed: %v", err)
		}
	}
	close(ids)
	for id := range ids {
		if id != "" {
			seen[id] = true
		}
	}
	if len(seen) != 1 {
		t.Fatalf("people made = %d, want 1", len(seen))
	}
}

// The yes to every new batch, case by case. A guest kept with contact_ok true for one list they joined has not said
// yes to every new batch, a signup has, and a time is kept only for a real choice, so Mission Control's Every new
// batch list counts exactly the people whose account box is ticked.
func TestDBBatchEmailsChoice(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	yes, no := true, false
	guest := func(t *testing.T, n, signupPage string) (string, []byte) {
		t.Helper()
		var id string
		if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (email, contact_ok) VALUES ($1, true) RETURNING id::text`, r.email(n)).Scan(&id); err != nil {
			t.Fatal(err)
		}
		if signupPage != "" {
			if _, err := r.pool.Exec(ctx, `UPDATE commerce.customers SET signup_page = $2, signup_at = now() WHERE id = $1`, id, signupPage); err != nil {
				t.Fatal(err)
			}
		}
		got, tok := r.signIn(t, n, r.email(n))
		if got.CustomerID != id {
			t.Fatalf("sign in = %+v, want the guest %s", got, id)
		}
		return id, HashToken(tok)
	}
	consents := func(t *testing.T, id string) string {
		t.Helper()
		var out string
		if err := r.peer.QueryRow(ctx, `SELECT coalesce(string_agg(channel || ' ' || CASE WHEN yes THEN 'yes' ELSE 'no' END
		  || ' ' || place || ' ' || words, '|' ORDER BY at, id), '') FROM commerce.consents WHERE customer_id = $1`, id).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	state := func(t *testing.T, id string) (box, ok, timed bool) {
		t.Helper()
		me, err := r.store.Shopper(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		if err := r.peer.QueryRow(ctx, `SELECT contact_ok, contact_ok_at IS NOT NULL FROM commerce.customers WHERE id = $1`, id).Scan(&ok, &timed); err != nil {
			t.Fatal(err)
		}
		// The signed in Notify me join reads the same value to decide whether to ask for the batch yes.
		row, err := r.store.q().GetCustomerByID(ctx, uid(id))
		if err != nil || row.ContactOk != me.BatchEmails {
			t.Fatalf("join reads %v, %v, account box %v", row.ContactOk, err, me.BatchEmails)
		}
		return me.BatchEmails, ok, timed
	}
	update := func(t *testing.T, h []byte, name *string, v *bool) {
		t.Helper()
		c := Choice{Batches: v}
		if v != nil {
			c.Place, c.Words = "account", "test words"
		}
		if ok, err := r.store.Update(ctx, h, name, c); err != nil || !ok {
			t.Fatalf("update = %v, %v", ok, err)
		}
	}

	t.Run("guest of one list ticks, then unticks, and keeps the list", func(t *testing.T) {
		id, h := guest(t, "g", "")
		if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.list_joins (customer_id, list_kind, list_id) VALUES ($1, 'product', uuidv7())`, id); err != nil {
			t.Fatal(err)
		}
		if box, _, timed := state(t, id); box || timed {
			t.Fatalf("before = box %v, timed %v, want unticked with no time", box, timed)
		}
		update(t, h, nil, &yes)
		if box, _, timed := state(t, id); !box || !timed {
			t.Fatalf("ticked = box %v, timed %v", box, timed)
		}
		update(t, h, nil, &no)
		box, ok, _ := state(t, id)
		var listYes bool
		if err := r.peer.QueryRow(ctx, `SELECT told_ok FROM commerce.list_joins WHERE customer_id = $1`, id).Scan(&listYes); err != nil {
			t.Fatal(err)
		}
		if box || ok || !listYes {
			t.Fatalf("unticked = box %v, contact_ok %v, list yes %v, want only the batch emails off", box, ok, listYes)
		}
		// Phase 6a: one choice record per real change, with its place and words; a second no adds none.
		update(t, h, nil, &no)
		if got := consents(t, id); got != "new_batches yes account test words|new_batches no account test words" {
			t.Fatalf("choice records = %q", got)
		}
	})

	t.Run("offers: off until ticked, recorded once per change", func(t *testing.T) {
		got, tok := r.signIn(t, "o", r.email("o"))
		h := HashToken(tok)
		me, err := r.store.Shopper(ctx, got.CustomerID)
		if err != nil || me.OffersEmails {
			t.Fatalf("new account offers = %v, %v, want off", me.OffersEmails, err)
		}
		for _, v := range []*bool{&yes, &yes, &no} {
			if ok, err := r.store.Update(ctx, h, nil, Choice{Offers: v, Place: "welcome", Words: "offer words"}); err != nil || !ok {
				t.Fatalf("offers update = %v, %v", ok, err)
			}
		}
		if me, _ = r.store.Shopper(ctx, got.CustomerID); me.OffersEmails {
			t.Fatal("offers still on after a no")
		}
		if got := consents(t, got.CustomerID); got != "offers yes welcome offer words|offers no welcome offer words" {
			t.Fatalf("choice records = %q", got)
		}
	})

	t.Run("review requests: on until a no, recorded once per change", func(t *testing.T) {
		got, tok := r.signIn(t, "rv", r.email("rv"))
		h := HashToken(tok)
		me, err := r.store.Shopper(ctx, got.CustomerID)
		if err != nil || !me.ReviewEmails {
			t.Fatalf("new account review requests = %v, %v, want on", me.ReviewEmails, err)
		}
		for _, v := range []*bool{&no, &no, &yes} {
			if ok, err := r.store.Update(ctx, h, nil, Choice{Reviews: v, Place: "account", Words: "review words"}); err != nil || !ok {
				t.Fatalf("review requests update = %v, %v", ok, err)
			}
		}
		if me, _ = r.store.Shopper(ctx, got.CustomerID); !me.ReviewEmails || me.OffersEmails {
			t.Fatalf("after no, no, yes: reviews %v offers %v, want reviews on and offers untouched", me.ReviewEmails, me.OffersEmails)
		}
		if got := consents(t, got.CustomerID); got != "reviews no account review words|reviews yes account review words" {
			t.Fatalf("choice records = %q", got)
		}
	})

	t.Run("a signup shows ticked", func(t *testing.T) {
		id, _ := guest(t, "s", "home")
		if box, _, _ := state(t, id); !box {
			t.Fatal("a person from a signup form shows unticked")
		}
	})

	t.Run("a new account saving its name or a no keeps no time", func(t *testing.T) {
		got, tok := r.signIn(t, "n", r.email("n"))
		name := "Renamed"
		update(t, HashToken(tok), &name, nil)
		update(t, HashToken(tok), nil, &no)
		if box, ok, timed := state(t, got.CustomerID); box || ok || timed {
			t.Fatalf("after name and no = box %v, contact_ok %v, timed %v, want all false", box, ok, timed)
		}
	})
}
