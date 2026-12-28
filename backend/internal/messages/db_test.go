package messages

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
)

// Database tests for campaign emails on the shared Neon dev branch. Off unless NORAVE_DB_TESTS=1. People are
// test-msg-...@example.com (the send is a fake that only records, so nothing is mailed), emails carry the code
// test-msg, and every row is removed again (the sends go with their email and person).

type sent struct {
	mu   sync.Mutex
	mail []account.Mail
}

func (s *sent) send(_ context.Context, m account.Mail) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mail = append(s.mail, m)
	return nil
}

type msgRig struct {
	pool *pgxpool.Pool
	svc  *Service
	out  *sent
}

func (r *msgRig) wipe() {
	ctx := context.Background()
	_, _ = r.pool.Exec(ctx, `DELETE FROM commerce.campaign_emails WHERE code = 'test-msg'`)
	_, _ = r.pool.Exec(ctx, `DELETE FROM commerce.customers WHERE email::text ILIKE 'test-msg-%@example.com'`)
}

func newMsgRig(t *testing.T) *msgRig {
	t.Helper()
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	pool, err := db.Open(os.Getenv("DATABASE_URL"), "norave-store-messages-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	// Noon IST today, moving with the real clock, so the test runs the same at any hour.
	real := time.Now()
	noon := dayStart(real).Add(12 * time.Hour)
	out := &sent{}
	r := &msgRig{pool: pool, out: out, svc: &Service{Pool: pool, Send: out.send, StoreURL: "https://norave.in",
		Team: []string{"test-msg-a@example.com", "test-msg-b@example.com", "test-msg-c@example.com", "test-msg-e@example.com"},
		Now:  func() time.Time { return noon.Add(time.Since(real)) }}}
	r.wipe()
	t.Cleanup(r.wipe)
	var other int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM commerce.message_sends s JOIN commerce.campaign_emails e
		ON e.id = s.email_id WHERE s.status = 'queued' AND e.code <> 'test-msg'`).Scan(&other); err != nil {
		t.Fatal(err)
	}
	if other > 0 {
		t.Skip("other campaign emails are waiting on this database; a run here would take them too")
	}
	return r
}

func (r *msgRig) person(t *testing.T, name string, offers bool, anonymised bool) string {
	t.Helper()
	var id string
	err := r.pool.QueryRow(context.Background(), `INSERT INTO commerce.customers (email, full_name, offers_ok, offers_ok_at, anonymised_at)
		VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $4 THEN now() END) RETURNING id::text`,
		"test-msg-"+name+"@example.com", "Test "+strings.ToUpper(name), offers, anonymised).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func (r *msgRig) uuid(t *testing.T) string {
	t.Helper()
	var id string
	if err := r.pool.QueryRow(context.Background(), `SELECT gen_random_uuid()::text`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func (r *msgRig) email(t *testing.T, people ...string) string {
	t.Helper()
	id := r.uuid(t)
	n, err := r.svc.Accept(context.Background(), Email{ID: id, CampaignID: r.uuid(t), Channel: "offers",
		Subject: "Hello {first_name}", Body: "The winter batch is open.", ButtonLabel: "See it", ButtonPath: "/shop",
		Code: "test-msg", SendAfter: time.Now().Add(-time.Minute), People: append(people, "not-a-uuid")})
	if err != nil || int(n) != len(people) {
		t.Fatalf("accept: queued %d of %d, %v", n, len(people), err)
	}
	return id
}

func (r *msgRig) status(t *testing.T, emailID, person string) (status, reason string) {
	t.Helper()
	if err := r.pool.QueryRow(context.Background(), `SELECT status, reason FROM commerce.message_sends WHERE email_id = $1 AND customer_id = $2`,
		emailID, person).Scan(&status, &reason); err != nil {
		t.Fatal(err)
	}
	return status, reason
}

func TestCampaignSendAndUnsubscribe(t *testing.T) {
	r := newMsgRig(t)
	ctx := context.Background()
	a := r.person(t, "a", true, false)  // said yes, on the team list: gets it
	b := r.person(t, "b", false, false) // said no
	c := r.person(t, "c", true, true)   // anonymised
	d := r.person(t, "d", true, false)  // said yes, but a shopper in a team run: left waiting, untouched
	e1 := r.email(t, a, b, c, d)

	// A repeat of the same email queues nobody twice.
	if n, err := r.svc.Accept(ctx, Email{ID: e1, CampaignID: r.uuid(t), Channel: "offers", Subject: "Hello {first_name}",
		Body: "The winter batch is open.", ButtonLabel: "See it", ButtonPath: "/shop", Code: "test-msg",
		SendAfter: time.Now().Add(-time.Minute), People: []string{a, b}}); err != nil || n != 0 {
		t.Fatalf("repeat queued %d, %v", n, err)
	}

	res, err := r.svc.Run(ctx, 20*time.Second)
	if err != nil || res.Sent != 1 || res.Skipped != 2 || res.More {
		t.Fatalf("run: %+v %v", res, err)
	}
	if len(r.out.mail) != 1 || r.out.mail[0].To != "test-msg-a@example.com" || r.out.mail[0].Subject != "Hello Test" {
		t.Fatalf("mail: %+v", r.out.mail)
	}
	m := r.out.mail[0]
	token := strings.TrimPrefix(m.Unsubscribe, "https://norave.in/v1/unsubscribe/")
	if !tokenPattern.MatchString(token) || !strings.Contains(m.HTML, "https://norave.in/unsubscribe/"+token) ||
		!strings.Contains(m.HTML, "utm_campaign=test-msg") {
		t.Fatalf("links: %q\n%s", m.Unsubscribe, m.HTML)
	}
	for p, want := range map[string]string{a: "sent/", b: "skipped/said_no", c: "skipped/cannot_email", d: "queued/"} {
		if s, why := r.status(t, e1, p); s+"/"+why != want {
			t.Errorf("person %s: %s/%s, want %s", p, s, why, want)
		}
	}

	// One a day: a second email to the same person waits for tomorrow morning.
	e2 := r.email(t, a)
	if res, err = r.svc.Run(ctx, 20*time.Second); err != nil || res.Sent != 0 || res.More {
		t.Fatalf("second run: %+v %v", res, err)
	}
	var notBefore time.Time
	if err := r.pool.QueryRow(ctx, `SELECT not_before FROM commerce.message_sends WHERE email_id = $1`, e2).Scan(&notBefore); err != nil {
		t.Fatal(err)
	}
	if s, _ := r.status(t, e2, a); s != "queued" || !notBefore.Equal(nextMorning(r.svc.now())) {
		t.Fatalf("second email %s until %v", s, notBefore.In(ist))
	}

	// The daily share: with it used up, a new person's email waits too, and nothing is sent.
	ePerson := r.person(t, "e", true, false)
	e3 := r.email(t, ePerson)
	r.svc.DailyShare = 1
	if res, err = r.svc.Run(ctx, 20*time.Second); err != nil || res.Sent != 0 || res.Held != "daily_share" {
		t.Fatalf("share run: %+v %v", res, err)
	}
	r.svc.DailyShare = 0

	// A new time for the email moves the people still waiting for it.
	later := time.Now().Add(2 * time.Hour).Truncate(time.Second)
	if _, err := r.svc.Accept(ctx, Email{ID: e3, CampaignID: r.uuid(t), Channel: "offers", Subject: "Hello {first_name}",
		Body: "The winter batch is open.", Code: "test-msg", SendAfter: later}); err != nil {
		t.Fatal(err)
	}
	var moved time.Time
	if err := r.pool.QueryRow(ctx, `SELECT not_before FROM commerce.message_sends WHERE email_id = $1`, e3).Scan(&moved); err != nil {
		t.Fatal(err)
	}
	if !moved.Equal(later) {
		t.Fatalf("waiting row kept %v, want %v", moved, later)
	}

	// Called off: what was still waiting is skipped at once, and a run sends nothing of it.
	if _, err := r.svc.Accept(ctx, Email{ID: e3, CallOff: true}); err != nil {
		t.Fatal(err)
	}
	if res, err = r.svc.Run(ctx, 20*time.Second); err != nil || res.Sent != 0 || len(r.out.mail) != 1 {
		t.Fatalf("called off run: %+v %v", res, err)
	}
	if s, why := r.status(t, e3, ePerson); s != "skipped" || why != "called_off" {
		t.Fatalf("called off: %s/%s", s, why)
	}

	// Unsubscribe: the page reads it without changing anything, the POST turns offers off once.
	info, err := r.svc.UnsubscribeInfo(ctx, token)
	if err != nil || info.Channel != "offers" || info.Done {
		t.Fatalf("info: %+v %v", info, err)
	}
	for i := 0; i < 2; i++ {
		if out, err := r.svc.Unsubscribe(ctx, token); err != nil || !out.Done {
			t.Fatalf("unsubscribe %d: %+v %v", i, out, err)
		}
	}
	var offers bool
	var noes int
	if err := r.pool.QueryRow(ctx, `SELECT c.offers_ok, (SELECT count(*) FROM commerce.consents k WHERE k.customer_id = c.id
		AND k.channel = 'offers' AND NOT k.yes AND k.place = 'email') FROM commerce.customers c WHERE c.id = $1`, a).Scan(&offers, &noes); err != nil {
		t.Fatal(err)
	}
	if offers || noes != 1 {
		t.Fatalf("after unsubscribe: offers %v, recorded noes %d", offers, noes)
	}
	// Said yes again on the account page, then used the old link: it means no now, and is recorded again. (The
	// store's own login may not change a choice by hand, so the schema owner's login stands in for the account page.)
	owner, err := pgx.Connect(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatalf("connect as the schema owner: %v", err)
	}
	defer func() { _ = owner.Close(ctx) }()
	if _, err := owner.Exec(ctx, `UPDATE commerce.customers SET offers_ok = true WHERE id = $1`, a); err != nil {
		t.Fatal(err)
	}
	if _, err := r.svc.Unsubscribe(ctx, token); err != nil {
		t.Fatal(err)
	}
	if err := r.pool.QueryRow(ctx, `SELECT c.offers_ok, (SELECT count(*) FROM commerce.consents k WHERE k.customer_id = c.id
		AND k.channel = 'offers' AND NOT k.yes AND k.place = 'email') FROM commerce.customers c WHERE c.id = $1`, a).Scan(&offers, &noes); err != nil {
		t.Fatal(err)
	}
	if offers || noes != 2 {
		t.Fatalf("old link after a new yes: offers %v, recorded noes %d", offers, noes)
	}
	if _, err := r.svc.UnsubscribeInfo(ctx, strings.Repeat("A", 43)); !errors.Is(err, ErrNoLink) {
		t.Fatalf("unknown link: %v", err)
	}
	// A skipped email has no link.
	if _, err := r.svc.Unsubscribe(ctx, token[:42]+"B"); !errors.Is(err, ErrNoLink) {
		t.Fatalf("changed link: %v", err)
	}
}

// Quiet hours: nothing goes and everything due waits for 9 AM.
func TestCampaignQuietHours(t *testing.T) {
	r := newMsgRig(t)
	a := r.person(t, "a", true, false)
	e := r.email(t, a)
	night := dayStart(time.Now()).Add(22 * time.Hour)
	r.svc.Now = func() time.Time { return night }
	res, err := r.svc.Run(context.Background(), 5*time.Second)
	if err != nil || res.Held != "quiet_hours" || res.Sent != 0 || len(r.out.mail) != 0 {
		t.Fatalf("night run: %+v %v", res, err)
	}
	var notBefore time.Time
	if err := r.pool.QueryRow(context.Background(), `SELECT not_before FROM commerce.message_sends WHERE email_id = $1`, e).Scan(&notBefore); err != nil {
		t.Fatal(err)
	}
	if !notBefore.Equal(nextMorning(night)) {
		t.Fatalf("waits until %v", notBefore.In(ist))
	}
}

// The Every new batch email: its link turns that yes off as the account page does and records the no.
func TestCampaignBatchesUnsubscribe(t *testing.T) {
	r := newMsgRig(t)
	ctx := context.Background()
	var f string
	if err := r.pool.QueryRow(ctx, `INSERT INTO commerce.customers (email, full_name, contact_ok, contact_ok_at, signup_page)
		VALUES ('test-msg-a@example.com', 'Test F', true, now(), 'test-msg') RETURNING id::text`).Scan(&f); err != nil {
		t.Fatal(err)
	}
	id := r.uuid(t)
	if _, err := r.svc.Accept(ctx, Email{ID: id, CampaignID: r.uuid(t), Channel: "new_batches", Subject: "A batch opens",
		Body: "The winter batch is open.", Code: "test-msg", SendAfter: time.Now().Add(-time.Minute), People: []string{f}}); err != nil {
		t.Fatal(err)
	}
	if res, err := r.svc.Run(ctx, 20*time.Second); err != nil || res.Sent != 1 {
		t.Fatalf("run: %+v %v", res, err)
	}
	m := r.out.mail[0]
	if !strings.Contains(m.HTML, "when a new batch opens") {
		t.Fatal("the why line does not name new batches")
	}
	token := strings.TrimPrefix(m.Unsubscribe, "https://norave.in/v1/unsubscribe/")
	if out, err := r.svc.Unsubscribe(ctx, token); err != nil || out.Channel != "new_batches" {
		t.Fatalf("unsubscribe: %+v %v", out, err)
	}
	var contact bool
	var noes int
	if err := r.pool.QueryRow(ctx, `SELECT c.contact_ok, (SELECT count(*) FROM commerce.consents k WHERE k.customer_id = c.id
		AND k.channel = 'new_batches' AND NOT k.yes AND k.place = 'email') FROM commerce.customers c WHERE c.id = $1`, f).Scan(&contact, &noes); err != nil {
		t.Fatal(err)
	}
	if contact || noes != 1 {
		t.Fatalf("after unsubscribe: contact %v, recorded noes %d", contact, noes)
	}
}

// When the sender says no: the claimed email goes back in the queue and everything due waits with it; with no clear
// answer one email is marked unknown (keeping its link) and the rest wait.
func TestCampaignSenderSaysNo(t *testing.T) {
	r := newMsgRig(t)
	ctx := context.Background()
	a, b := r.person(t, "a", true, false), r.person(t, "b", true, false)
	e := r.email(t, a, b)
	r.svc.Send = func(context.Context, account.Mail) error { return account.ErrMailQuota }
	res, err := r.svc.Run(ctx, 20*time.Second)
	if err != nil || res.Held != "day_used_up" || res.Sent != 0 || res.More {
		t.Fatalf("quota run: %+v %v", res, err)
	}
	morning := nextMorning(r.svc.now())
	for _, p := range []string{a, b} {
		var status string
		var notBefore time.Time
		var hash []byte
		if err := r.pool.QueryRow(ctx, `SELECT status, not_before, unsub_hash FROM commerce.message_sends WHERE email_id = $1 AND customer_id = $2`,
			e, p).Scan(&status, &notBefore, &hash); err != nil {
			t.Fatal(err)
		}
		if status != "queued" || !notBefore.Equal(morning) || hash != nil {
			t.Fatalf("%s: %s until %v, hash kept %v", p, status, notBefore.In(ist), hash != nil)
		}
	}

	if _, err := r.pool.Exec(ctx, `UPDATE commerce.message_sends SET not_before = now() WHERE email_id = $1`, e); err != nil {
		t.Fatal(err)
	}
	r.svc.Send = func(context.Context, account.Mail) error { return errors.New("connection reset") }
	if res, err = r.svc.Run(ctx, 20*time.Second); err != nil || res.Held != "no_answer" {
		t.Fatalf("no answer run: %+v %v", res, err)
	}
	var unknown, waiting, links int
	if err := r.pool.QueryRow(ctx, `SELECT count(*) FILTER (WHERE status = 'unknown'), count(*) FILTER (WHERE status = 'queued'),
		count(unsub_hash) FROM commerce.message_sends WHERE email_id = $1`, e).Scan(&unknown, &waiting, &links); err != nil {
		t.Fatal(err)
	}
	if unknown != 1 || waiting != 1 || links != 1 {
		t.Fatalf("unknown %d, waiting %d, links kept %d", unknown, waiting, links)
	}
}

// Step 15g: the campaign's picture travels with its email and shows from the store's media host; a key that is not a
// 16:9 picture on that host is dropped and the email still goes, without one.
func TestCampaignPicture(t *testing.T) {
	r := newMsgRig(t)
	ctx := context.Background()
	r.svc.MediaBase = "https://media.example.com"
	a := r.person(t, "a", true, false)
	b := r.person(t, "b", true, false)
	for person, key := range map[string]string{a: "media/abc/v1-0a/16x9/960.webp", b: "https://evil.example/x.webp"} {
		if _, err := r.svc.Accept(ctx, Email{ID: r.uuid(t), CampaignID: r.uuid(t), Channel: "offers", Subject: "Pictured",
			Body: "The belts are here.", Code: "test-msg", ImageKey: key, ImageAlt: "Two belts on oak",
			SendAfter: time.Now().Add(-time.Minute), People: []string{person}}); err != nil {
			t.Fatal(err)
		}
	}
	var keys []string
	rows, err := r.pool.Query(ctx, `SELECT image_key FROM commerce.campaign_emails WHERE code = 'test-msg' ORDER BY image_key`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var k string
		_ = rows.Scan(&k)
		keys = append(keys, k)
	}
	if len(keys) != 2 || keys[0] != "" || keys[1] != "media/abc/v1-0a/16x9/960.webp" {
		t.Fatalf("kept keys %q", keys)
	}
	if _, err := r.svc.Run(ctx, 20*time.Second); err != nil {
		t.Fatal(err)
	}
	pictured := 0
	for _, m := range r.out.mail {
		if strings.Contains(m.HTML, `<img src="https://media.example.com/media/abc/v1-0a/16x9/960.webp" alt="Two belts on oak"`) {
			pictured++
		} else if strings.Contains(m.HTML, "<img") {
			t.Errorf("an email showed a picture it should not: %s", m.To)
		}
	}
	if len(r.out.mail) != 2 || pictured != 1 {
		t.Errorf("sent %d, with the picture %d", len(r.out.mail), pictured)
	}
}

// TestReviewRequestSendAndUnsubscribe: a review request (8d) goes to a buyer on until they say no, skips one who said
// no, and its link turns off only review requests, recorded once.
func TestReviewRequestSendAndUnsubscribe(t *testing.T) {
	r := newMsgRig(t)
	ctx := context.Background()
	yes := r.person(t, "a", false, false) // review requests on by default, offers off
	no := r.person(t, "b", true, false)
	owner, err := pgx.Connect(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatalf("connect as the schema owner: %v", err)
	}
	defer func() { _ = owner.Close(ctx) }()
	if _, err := owner.Exec(ctx, `UPDATE commerce.customers SET reviews_ok = false WHERE id = $1`, no); err != nil {
		t.Fatal(err)
	}
	id := r.uuid(t)
	if _, err := r.svc.Accept(ctx, Email{ID: id, CampaignID: r.uuid(t), Channel: "reviews", Subject: "How is it, {first_name}?",
		Body: "Tell us how it fits.", ButtonLabel: "Write a review", ButtonPath: "/orders/NRV-1", Code: "test-msg",
		SendAfter: time.Now().Add(-time.Minute), People: []string{yes, no}}); err != nil {
		t.Fatal(err)
	}
	if res, err := r.svc.Run(ctx, 20*time.Second); err != nil || res.Sent != 1 || res.Skipped != 1 {
		t.Fatalf("run: %+v %v", res, err)
	}
	if s, why := r.status(t, id, no); s != "skipped" || why != "said_no" {
		t.Fatalf("said no: %s/%s", s, why)
	}
	m := r.out.mail[0]
	if m.To != "test-msg-a@example.com" || !strings.Contains(m.HTML, "was delivered") {
		t.Fatalf("mail to %s:\n%s", m.To, m.HTML)
	}
	token := strings.TrimPrefix(m.Unsubscribe, "https://norave.in/v1/unsubscribe/")
	for i := 0; i < 2; i++ {
		if out, err := r.svc.Unsubscribe(ctx, token); err != nil || !out.Done || out.Channel != "reviews" {
			t.Fatalf("unsubscribe %d: %+v %v", i, out, err)
		}
	}
	var reviews, offers bool
	var noes int
	if err := r.pool.QueryRow(ctx, `SELECT c.reviews_ok, c.offers_ok, (SELECT count(*) FROM commerce.consents k WHERE k.customer_id = c.id
		AND k.channel = 'reviews' AND NOT k.yes AND k.place = 'email') FROM commerce.customers c WHERE c.id = $1`, yes).Scan(&reviews, &offers, &noes); err != nil {
		t.Fatal(err)
	}
	if reviews || offers || noes != 1 {
		t.Fatalf("after unsubscribe: reviews %v, offers %v, recorded noes %d", reviews, offers, noes)
	}
}

// TestBirthdayNoteSendAndUnsubscribe: the note (G3) goes on the day and never after it, and its link takes the birthday
// off the account and leaves the rest of the profile, recorded once.
func TestBirthdayNoteSendAndUnsubscribe(t *testing.T) {
	r := newMsgRig(t)
	ctx := context.Background()
	born := func(name, day string) string {
		id := r.person(t, name, false, false)
		if _, err := r.pool.Exec(ctx, `INSERT INTO commerce.customer_profiles (customer_id, birth_day, birth_month, gender)
			SELECT $1::uuid, extract(day FROM d), extract(month FROM d), 'woman' FROM (SELECT ($2)::date AS d) x`, id, day); err != nil {
			t.Fatal(err)
		}
		return id
	}
	send := func(day string, people ...string) string {
		noon, err := time.ParseInLocation("2006-01-02 15", day+" 12", ist)
		if err != nil {
			t.Fatal(err)
		}
		r.svc.Now = func() time.Time { return noon }
		id := r.uuid(t)
		if _, err := r.svc.Accept(ctx, Email{ID: id, CampaignID: r.uuid(t), Channel: "birthday", Subject: "Happy birthday, {first_name}",
			Body: "Have a good year.", ButtonLabel: "Visit us", ButtonPath: "/shop", Code: "test-msg", SendAfter: time.Now().Add(-time.Minute), People: people}); err != nil {
			t.Fatal(err)
		}
		// One step is enough for the clock that stands still here: the run ends when nothing is due.
		if _, err := r.svc.Run(ctx, time.Second); err != nil {
			t.Fatal(err)
		}
		return id
	}
	today, late, leap := born("a", "1990-06-15"), born("b", "1990-06-14"), born("c", "1992-02-29")
	id := send("2027-06-15", today, late)
	if s, _ := r.status(t, id, today); s != "sent" {
		t.Fatalf("on the day: %s", s)
	}
	if s, why := r.status(t, id, late); s != "skipped" || why != "too_late" {
		t.Fatalf("the day after: %s/%s", s, why)
	}
	id = send("2027-02-28", leap)
	if s, why := r.status(t, id, leap); s != "sent" {
		t.Fatalf("29 February in a year without one: %s/%s", s, why)
	}
	token := strings.TrimPrefix(r.out.mail[0].Unsubscribe, "https://norave.in/v1/unsubscribe/")
	for i := 0; i < 2; i++ {
		if out, err := r.svc.Unsubscribe(ctx, token); err != nil || out.Channel != "birthday" {
			t.Fatalf("unsubscribe %d: %+v %v", i, out, err)
		}
	}
	var got string
	if err := r.pool.QueryRow(ctx, `SELECT (p.birth_day IS NULL AND p.birth_month IS NULL)::text || ' ' || p.gender || ' ' ||
		(SELECT count(*) FROM commerce.consents k WHERE k.customer_id = p.customer_id AND k.channel = 'birthday' AND NOT k.yes)
		FROM commerce.customer_profiles p WHERE p.customer_id = $1`, today).Scan(&got); err != nil || got != "true woman 1" {
		t.Fatalf("after unsubscribe: %q %v", got, err)
	}
}
