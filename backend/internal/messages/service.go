// Package messages sends campaign emails (Phase 15, 15a). Mission Control writes an email and chooses who gets it
// and publishes both for the store; the store keeps them, queues one row per person and sends a few at a time
// each time Mission Control's worker calls the signed /internal/v1/messages/run, under these rules, checked at the moment of sending:
//
//   - only while the person's yes for what the email is for still holds, and never to an address that cannot get
//     email (anonymised, none, or .invalid);
//   - at most one campaign email a person an IST day, and none in quiet hours (9 PM to 9 AM IST);
//   - at most the daily share (60) an IST day, so Resend's free 100 keep room for sign in codes and order emails;
//   - each email claimed in its row before it goes, so two runs never send it twice; a send stopped half way is
//     marked unknown, never sent again;
//   - outside production (MARKETING_SEND=team) only to the team addresses given, so a test never mails a shopper.
//
// Every email carries an unsubscribe link and the one click headers (RFC 8058); only a POST changes anything.
// Plan: norave-workspace/08-strategy/tech/PHASE-15-CAMPAIGNS-PLAN.md.
package messages

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/checkout"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// The defaults: the daily share and the quiet hours (IST).
const (
	DefaultDailyShare = 60
	quietFrom         = 21 // 9 PM
	quietTo           = 9  // 9 AM
	// sendGap spaces the sends: Resend takes 2 a second, shared with sign in codes and order emails.
	sendGap = 600 * time.Millisecond
)

var ist = time.FixedZone("IST", 5*60*60+30*60)

// Service queues and sends campaign emails.
type Service struct {
	Pool *pgxpool.Pool
	// Send sends one email through the store's sender (account.Service.SendMail).
	Send func(ctx context.Context, m account.Mail) error
	// StoreURL is the store's public address, for links and the unsubscribe address.
	StoreURL string
	// MediaBase is the media host the campaign's picture is shown from (MEDIA_PUBLIC_BASE_URL); "" shows none.
	MediaBase string
	// Everyone sends to every shopper who said yes (production); otherwise only to the Team addresses (lower case),
	// and everyone else's emails wait untouched.
	Everyone bool
	Team     []string
	// DailyShare is the most campaign emails an IST day; 0 means DefaultDailyShare.
	DailyShare int
	// Now is the clock; nil means time.Now.
	Now func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Service) share() int {
	if s.DailyShare > 0 {
		return s.DailyShare
	}
	return DefaultDailyShare
}

// dayStart is midnight IST of t's day.
func dayStart(t time.Time) time.Time {
	l := t.In(ist)
	return time.Date(l.Year(), l.Month(), l.Day(), 0, 0, 0, 0, ist)
}

// quiet says whether t falls in quiet hours.
func quiet(t time.Time) bool {
	h := t.In(ist).Hour()
	return h >= quietFrom || h < quietTo
}

// nextMorning is the next 9 AM IST after t (today's when it is still early).
func nextMorning(t time.Time) time.Time {
	nine := dayStart(t).Add(quietTo * time.Hour)
	if t.Before(nine) {
		return nine
	}
	return nine.AddDate(0, 0, 1)
}

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func uuidOf(s string) (pgtype.UUID, bool) {
	var u pgtype.UUID
	if err := u.Scan(s); err != nil || !u.Valid {
		return pgtype.UUID{}, false
	}
	return u, true
}

// ---- Accepting an email from Mission Control ----

// Email is a campaign email as Mission Control publishes it (read by the store in step 15d), with its people.
type Email struct {
	ID          string `json:"id"`
	CampaignID  string `json:"campaign_id"`
	Channel     string `json:"channel"`
	ListKind    string `json:"list_kind,omitempty"`
	ListID      string `json:"list_id,omitempty"`
	Subject     string `json:"subject"`
	Body        string `json:"body"`
	ButtonLabel string `json:"button_label"`
	ButtonPath  string `json:"button_path"`
	Code        string `json:"code"`
	// ImageKey is the campaign's 16:9 picture on the media host (step 15g), "" for none; ImageAlt describes it.
	ImageKey  string    `json:"image_key"`
	ImageAlt  string    `json:"image_alt"`
	SendAfter time.Time `json:"send_after"`
	// People are the customers Mission Control chose.
	People []string `json:"people"`
	// CallOff calls the email back: nothing more of it goes.
	CallOff bool `json:"call_off"`
}

// channels are what an email may be for (commerce.campaign_emails.channel), and codePattern a campaign code.
var (
	channels    = map[string]bool{"offers": true, "new_batches": true, "list": true, "reviews": true, "birthday": true}
	codePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,59}$`)
	// imagePattern is a 16:9 picture's key on the media host, as commerce.campaign_emails allows it.
	imagePattern = regexp.MustCompile(`^media/[a-z0-9-]{1,40}/[a-z0-9-]{1,40}/16x9/[0-9]{2,4}\.webp$`)
)

// ErrBadEmail is a campaign email that cannot be kept (a missing id, subject, send time or list, an unknown channel
// or a bad code).
var ErrBadEmail = errors.New("the campaign email is not usable")

// Accept keeps the email and queues its people, in one step. Safe to repeat: a person is queued once per email.
func (s *Service) Accept(ctx context.Context, e Email) (queued int64, err error) {
	id, ok := uuidOf(e.ID)
	if !ok {
		return 0, ErrBadEmail
	}
	campaign, ok := uuidOf(e.CampaignID)
	if !e.CallOff && (!ok || e.SendAfter.IsZero() || strings.TrimSpace(e.Subject) == "" || !channels[e.Channel] || !codePattern.MatchString(e.Code)) {
		return 0, ErrBadEmail
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := dbq.New(tx)
	if e.CallOff {
		if _, err := q.CallOffCampaignEmail(ctx, id); err != nil {
			return 0, fmt.Errorf("call off: %w", err)
		}
		return 0, tx.Commit(ctx)
	}
	p := dbq.PutCampaignEmailParams{ID: id, CampaignID: campaign, Channel: e.Channel, Subject: e.Subject, Body: e.Body,
		ButtonLabel: e.ButtonLabel, ButtonPath: e.ButtonPath, Code: e.Code, SendAfter: ts(e.SendAfter)}
	if imagePattern.MatchString(e.ImageKey) {
		p.ImageKey, p.ImageAlt = e.ImageKey, strings.TrimSpace(e.ImageAlt)
		if len([]rune(p.ImageAlt)) > 300 {
			p.ImageAlt = string([]rune(p.ImageAlt)[:300])
		}
	}
	if e.Channel == "list" {
		list, ok := uuidOf(e.ListID)
		if !ok || e.ListKind == "" {
			return 0, ErrBadEmail
		}
		kind := e.ListKind
		p.ListKind, p.ListID = &kind, list
	}
	changed, err := q.PutCampaignEmail(ctx, p)
	if err != nil {
		return 0, fmt.Errorf("keep email: %w", err)
	}
	if changed > 0 {
		// A new time for the email moves the people already waiting for it.
		if err := q.RescheduleQueued(ctx, id); err != nil {
			return 0, fmt.Errorf("reschedule: %w", err)
		}
	}
	people := make([]pgtype.UUID, 0, len(e.People))
	for _, raw := range e.People {
		if u, ok := uuidOf(raw); ok {
			people = append(people, u)
		}
	}
	if len(people) > 0 {
		if queued, err = q.QueueCampaignPeople(ctx, dbq.QueueCampaignPeopleParams{EmailID: id, People: people}); err != nil {
			return 0, fmt.Errorf("queue people: %w", err)
		}
	}
	return queued, tx.Commit(ctx)
}

// ---- Sending ----

// Result is what one run did, for Mission Control's worker: More says to call again.
type Result struct {
	Sent    int    `json:"sent"`
	Skipped int    `json:"skipped"`
	More    bool   `json:"more"`
	Held    string `json:"held,omitempty"` // why sending stopped for now: quiet_hours, daily_share, or what afterSend says
}

// newToken is an unsubscribe token and the hash kept of it.
func newToken() (string, []byte, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", nil, fmt.Errorf("unsubscribe token: %w", err)
	}
	t := base64.RawURLEncoding.EncodeToString(b)
	return t, HashToken(t), nil
}

// HashToken is how an unsubscribe token is looked up.
func HashToken(t string) []byte {
	h := sha256.Sum256([]byte(t))
	return h[:]
}

// The verdicts on a claimed email besides sending it.
const (
	verdictSend     = ""
	verdictTomorrow = "tomorrow" // already had one today: back in the queue for the next morning
)

// verdict is what to do with one claimed email: send it, put it back for tomorrow, or skip it for the reason given.
// (A team run never claims anyone else's email, so that is not checked here.)
func (s *Service) verdict(f dbq.SendFactsRow) string {
	email := strings.ToLower(strings.TrimSpace(f.Email))
	switch {
	case f.CalledOff:
		return "called_off"
	case f.Anonymised || email == "" || strings.HasSuffix(email, ".invalid"):
		return "cannot_email"
	case f.Channel == "offers" && !f.OffersOk, f.Channel == "new_batches" && !f.BatchesOk, f.Channel == "list" && !f.ListOk,
		f.Channel == "reviews" && !f.ReviewsOk, f.Channel == "birthday" && !f.BirthdayGiven:
		return "said_no"
	case f.Channel == "birthday" && !f.BirthdayToday:
		return "too_late" // a note a day late is worse than none
	case f.SentToday:
		return verdictTomorrow
	}
	return verdictSend
}

// why is the line beside Unsubscribe: what the person said yes to.
func why(channel, brand string) string {
	switch channel {
	case "new_batches":
		return "You are getting this because you asked " + brand + " to tell you when a new batch opens."
	case "list":
		return "You are getting this because you asked " + brand + " to tell you about this piece."
	case "reviews":
		return "You are getting this because your order from " + brand + " was delivered."
	case "birthday":
		return "You are getting this because you gave " + brand + " your birthday."
	}
	return "You are getting this because you asked " + brand + " for news and offers."
}

// afterSend is what a send's answer means: the row's status and reason, when it may go again (queued only), and
// why the run stops for now ("" to carry on).
func afterSend(err error, now time.Time) (status, reason string, later time.Time, stop string) {
	switch {
	case err == nil:
		return "sent", "", time.Time{}, ""
	case errors.Is(err, account.ErrMailOff):
		return "queued", "", now.Add(time.Hour), "not_set_up"
	case errors.Is(err, account.ErrMailQuota):
		return "queued", "", nextMorning(now), "day_used_up"
	case errors.Is(err, account.ErrMailBusy):
		return "queued", "", now.Add(time.Minute), "slow_down"
	case errors.Is(err, account.ErrMailDown):
		return "queued", "", now.Add(30 * time.Minute), "sender_down"
	case errors.Is(err, account.ErrMailRefused):
		return "failed", "refused", time.Time{}, ""
	}
	// No clear answer (a lost connection, a timeout): it may have arrived, so it never goes again. The run stops
	// too, so a broken connection costs one email, not the day's share.
	return "unknown", "no_answer", now.Add(30 * time.Minute), "no_answer"
}

// Run sends what is due until the time budget runs out, the daily share is used or nothing is left.
func (s *Service) Run(ctx context.Context, budget time.Duration) (Result, error) {
	var r Result
	q := dbq.New(s.Pool)
	start := s.now()
	if _, err := q.EndStuckSends(ctx); err != nil {
		return r, fmt.Errorf("end stuck sends: %w", err)
	}
	hold := func(reason string, until time.Time) (Result, error) {
		r.Held = reason
		if _, err := q.HoldDue(ctx, ts(until)); err != nil {
			return r, fmt.Errorf("hold: %w", err)
		}
		return r, nil
	}
	if quiet(start) {
		return hold("quiet_hours", nextMorning(start))
	}
	brand, tagline := s.house(ctx, q)
	base := strings.TrimRight(s.StoreURL, "/")
	deadline := start.Add(budget)
	for s.now().Before(deadline) {
		if r.Sent > 0 && (!s.now().Add(sendGap).Before(deadline) || !pause(ctx, sendGap)) {
			break
		}
		// Counted again before every email, so two runs at once still keep to the share (each claim is its own row).
		sent, err := q.SentSince(ctx, ts(dayStart(s.now())))
		if err != nil {
			return r, fmt.Errorf("sent today: %w", err)
		}
		if int(sent) >= s.share() {
			return hold("daily_share", nextMorning(s.now()))
		}
		token, hash, err := newToken()
		if err != nil {
			return r, err
		}
		claim, err := q.ClaimNextSend(ctx, dbq.ClaimNextSendParams{UnsubHash: hash, Everyone: s.Everyone, Team: s.Team})
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return r, fmt.Errorf("claim: %w", err)
		}
		finish := func(status, reason string, later time.Time) error {
			p := dbq.FinishSendParams{ID: claim.ID, Status: status, Reason: reason}
			if !later.IsZero() {
				p.NotBefore = ts(later)
			}
			return q.FinishSend(ctx, p)
		}
		facts, err := q.SendFacts(ctx, dbq.SendFactsParams{SendID: claim.ID, Since: ts(dayStart(s.now()))})
		if err != nil {
			// Put it back so a database hiccup never leaves it to turn unknown.
			_ = finish("queued", "", time.Time{})
			return r, fmt.Errorf("send facts: %w", err)
		}
		switch v := s.verdict(facts); v {
		case verdictSend:
		case verdictTomorrow:
			if err := finish("queued", "", nextMorning(s.now())); err != nil {
				return r, fmt.Errorf("put back: %w", err)
			}
			continue
		default:
			r.Skipped++
			if err := finish("skipped", v, time.Time{}); err != nil {
				return r, fmt.Errorf("skip: %w", err)
			}
			continue
		}
		l := checkout.CampaignLetter(checkout.CampaignLetterIn{To: facts.Email, FullName: facts.FullName,
			Subject: facts.Subject, Body: facts.Body, ButtonLabel: facts.ButtonLabel, ButtonURL: facts.ButtonPath,
			Code: facts.Code, StoreURL: base, Brand: brand, Tagline: tagline, Image: s.image(facts.ImageKey), ImageAlt: facts.ImageAlt,
			Unsubscribe: base + "/unsubscribe/" + token, Why: why(facts.Channel, brand)})
		sendErr := s.Send(ctx, account.Mail{To: l.To, Subject: l.Subject, Text: l.Text, HTML: l.HTML,
			Unsubscribe: base + "/v1/unsubscribe/" + token})
		status, reason, later, stop := afterSend(sendErr, s.now())
		if err := finish(status, reason, later); err != nil {
			if status == "sent" {
				// The email went; only its row could not say so. It stays "sending", turns unknown, never goes again.
				slog.ErrorContext(ctx, "A campaign email went but its record could not be saved", "error", err)
				r.Sent++
				continue
			}
			return r, fmt.Errorf("finish %s: %w", status, err)
		}
		switch status {
		case "sent":
			r.Sent++
		case "failed", "unknown":
			slog.WarnContext(ctx, "A campaign email could not be sent", "outcome", status, "error", sendErr)
		}
		if stop != "" {
			slog.WarnContext(ctx, "Campaign emails paused, the email sender cannot take more now", "reason", stop)
			return hold(stop, later)
		}
	}
	more, err := q.MoreDue(ctx, dbq.MoreDueParams{Everyone: s.Everyone, Team: s.Team})
	if err != nil {
		return r, fmt.Errorf("more due: %w", err)
	}
	r.More = more
	if r.Sent > 0 || r.Skipped > 0 {
		slog.InfoContext(ctx, "Campaign emails sent", "sent", r.Sent, "skipped", r.Skipped, "more", r.More)
	}
	return r, nil
}

// pause waits d, or answers false when the request is cancelled first.
func pause(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return true
	case <-ctx.Done():
		return false
	}
}

// house is the brand's name and line for the email's lockup and closing.
func (s *Service) house(ctx context.Context, q *dbq.Queries) (string, string) {
	var site []byte
	if row, err := q.GetPublishedSite(ctx); err == nil {
		site = row.Payload
	} else if !errors.Is(err, pgx.ErrNoRows) {
		slog.WarnContext(ctx, "Campaign email could not read the brand name, using the default", "error", err)
	}
	return checkout.House(site)
}

// image is the address of a campaign's picture on the store's own media host, or "" when there is none (or no host).
// shortcut: the 16:9 variants are WebP, which Outlook for Windows does not show (the alt text shows instead); add a
// JPEG variant to the media library if shoppers on it matter.
func (s *Service) image(key string) string {
	if s.MediaBase == "" || !imagePattern.MatchString(key) {
		return ""
	}
	return strings.TrimRight(s.MediaBase, "/") + "/" + key
}

// PreviewIn is a campaign email being written in Mission Control, to show it as the person will get it.
type PreviewIn struct {
	Channel     string `json:"channel"`
	Subject     string `json:"subject" validate:"max=150"`
	Body        string `json:"body" validate:"max=5000"`
	ButtonLabel string `json:"button_label" validate:"max=40"`
	ButtonPath  string `json:"button_path" validate:"max=300"`
	Code        string `json:"code" validate:"max=60"`
	ImageKey    string `json:"image_key" validate:"max=200"`
	ImageAlt    string `json:"image_alt" validate:"max=300"`
	// FullName fills {first_name}: a sample name in a preview, the member's own in a test.
	FullName string `json:"full_name" validate:"max=120"`
}

// Preview is the finished email: the store's own letter, so Mission Control shows exactly what shoppers get.
type Preview struct {
	Subject string `json:"subject"`
	HTML    string `json:"html"`
	Text    string `json:"text"`
}

// Preview writes the email as the store would send it, with an unsubscribe link that leads nowhere real.
func (s *Service) Preview(ctx context.Context, in PreviewIn) Preview {
	brand, tagline := s.house(ctx, dbq.New(s.Pool))
	base := strings.TrimRight(s.StoreURL, "/")
	l := checkout.CampaignLetter(checkout.CampaignLetterIn{FullName: in.FullName, Subject: in.Subject, Body: in.Body,
		ButtonLabel: in.ButtonLabel, ButtonURL: in.ButtonPath, Code: in.Code, StoreURL: base, Brand: brand,
		Tagline: tagline, Image: s.image(in.ImageKey), ImageAlt: in.ImageAlt, Unsubscribe: base + "/unsubscribe/preview", Why: why(in.Channel, brand)})
	return Preview{Subject: l.Subject, HTML: l.HTML, Text: l.Text}
}
