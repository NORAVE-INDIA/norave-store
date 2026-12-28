package checkout

import (
	"context"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/people"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

// Ask us a question (G4): anyone may ask from the contact page, with no order and no account. The question is a ticket
// like Help with this order (tickets.go), without an order: the asker's name and email stand on the ticket, the team
// answers from Mission Control's Complaints, and every reply goes by email, as there is no order page to show it on.

// Kinds of question email.
const (
	MailQuestionOpened = "question_opened"
	MailQuestionReply  = "question_reply"
	MailQuestionClosed = "question_closed"
)

// QuestionsPerDay is how many questions one email may ask in a day.
const QuestionsPerDay = 5

// maxAskerName is the longest name, as the database holds it.
const maxAskerName = 100

// ErrTooManyQuestions means the email reached QuestionsPerDay.
var ErrTooManyQuestions = errors.New("checkout: too many questions today")

// QuestionRequest is the contact page's form. Honeypot is a field people never see: a filled one is a robot.
type QuestionRequest struct {
	Name     string `json:"name" validate:"max=400"`
	Email    string `json:"email" validate:"max=300"`
	Body     string `json:"body" validate:"max=8000"`
	Honeypot string `json:"nv_hp_x" validate:"max=300"`
}

// QuestionFields are the fields a question was refused for, with the words the shopper reads.
type QuestionFields map[string]string

func (QuestionFields) Error() string { return "checkout: the question has something to fix" }

// check cleans the form and says what is wrong with it.
func (q QuestionRequest) check() (name, email, body string, err error) {
	bad := QuestionFields{}
	name = strings.Join(strings.Fields(q.Name), " ")
	if name, _ = ticketWords(name); name == "" || utf8.RuneCountInString(name) > maxAskerName {
		bad["name"] = "Please enter your name."
	}
	c, ok := people.ParseContact(q.Email)
	if !ok || c.Kind != people.Email {
		bad["email"] = "Please enter a full email address, for example name@example.com."
	}
	body, ok = ticketWords(q.Body)
	if !ok {
		bad["body"] = fmt.Sprintf("Please write your question, up to %d letters.", MaxTicketWords)
	}
	if len(bad) > 0 {
		return "", "", "", bad
	}
	return name, c.Value, body, nil
}

// Ask opens a question from the contact page and answers its ticket number. A robot is told nothing was wrong ("").
func (b *Book) Ask(ctx context.Context, req QuestionRequest) (string, error) {
	if req.Honeypot != "" {
		return "", nil
	}
	name, email, body, err := req.check()
	if err != nil {
		return "", err
	}
	id, number, err := b.Records.OpenQuestion(ctx, name, email, body, b.now().Add(-24*time.Hour))
	if err != nil {
		return "", err
	}
	slog.InfoContext(ctx, "A question asked on the contact page, ticket opened", "ticket", number)
	b.notifyQuestion(ctx, id, MailQuestionOpened)
	return number, nil
}

func (s *Service) notifyQuestion(ctx context.Context, ticketID, kind string) {
	if s.NotifyQuestion != nil {
		s.NotifyQuestion(ctx, ticketID, kind)
	}
}

// OpenQuestion implements Records: under the email's daily limit, the ticket and its first message together.
func (s PGStore) OpenQuestion(ctx context.Context, name, email, body string, since time.Time) (id, number string, err error) {
	err = s.inTx(ctx, func(q *dbq.Queries) error {
		if err := q.LockAskerTickets(ctx, email); err != nil {
			return fmt.Errorf("lock questions: %w", err)
		}
		n, err := q.QuestionsAskedSince(ctx, dbq.QuestionsAskedSinceParams{Email: email, Since: pgtype.Timestamptz{Time: since, Valid: true}})
		if err != nil {
			return fmt.Errorf("count questions: %w", err)
		}
		if n >= QuestionsPerDay {
			return ErrTooManyQuestions
		}
		t, err := q.OpenQuestion(ctx, dbq.OpenQuestionParams{Name: name, Email: email})
		if err != nil {
			return fmt.Errorf("open question: %w", err)
		}
		id, number = idOf(t.ID), t.Number
		return q.AddTicketMessage(ctx, dbq.AddTicketMessageParams{TicketID: t.ID, Author: "shopper", Actor: "", Body: body})
	})
	return id, number, err
}

// NotifyQuestion sends one question email in the background. Unlike order emails it is only logged, not kept: the
// record of emails belongs to an order.
func (m OrderMail) NotifyQuestion(ctx context.Context, ticketID, kind string) {
	if m.Send == nil {
		slog.WarnContext(ctx, "Question email not sent, email is not set up", "kind", kind)
		return
	}
	logging.Go(context.WithoutCancel(ctx), "question email", func() {
		if err := m.sendQuestion(context.WithoutCancel(ctx), ticketID, kind); err != nil {
			slog.WarnContext(ctx, "Question email not sent", "kind", kind, "error", err)
		}
	})
}

func (m OrderMail) sendQuestion(ctx context.Context, ticketID, kind string) error {
	t, err := m.Store.q().QuestionForMail(ctx, uid(ticketID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil // the asker deleted their account meanwhile
	}
	if err != nil {
		return fmt.Errorf("read question for email: %w", err)
	}
	if err := m.Send(ctx, questionLetter(ctx, t, kind, publishedWords(m.site(ctx, kind), kind))); err != nil {
		return err
	}
	slog.InfoContext(ctx, "Question email sent", "ticket", t.Number, "kind", kind)
	return nil
}

// questionDetails are the details a question email can fill in. The first email goes to an address nobody has proved
// is theirs, so it never repeats what was typed, the name included: else the form would send a stranger anyone's words.
func questionDetails(t dbq.QuestionForMailRow, kind string) map[string]string {
	vals := map[string]string{"ticket_number": t.Number}
	switch kind {
	case MailQuestionReply:
		vals["customer_name"], vals["reply"] = t.Name, t.Reply
	case MailQuestionClosed:
		vals["customer_name"], vals["outcome"] = t.Name, t.Outcome
	}
	return vals
}

// questionLetter is a question email in the house frame: the lockup, a serif title, the words, the closing.
func questionLetter(ctx context.Context, t dbq.QuestionForMailRow, kind string, w emailWords) Letter {
	vals := questionDetails(t, kind)
	words, ok := w.fill(vals)
	if !ok {
		slog.WarnContext(ctx, "Question email wording names a detail this email does not have, using the default", "kind", kind)
		words, _ = defaultWordsOf(kind).fill(vals)
	}
	brand := nonEmpty(w.Brand, "NORAVÉ")[0]
	var b strings.Builder
	writeMailOpen(&b, words.Subject, nonEmpty(words.Title, words.Subject)[0], brand)
	writeMailWords(&b, words)
	b.WriteString(`<p style="margin:0 0 44px;text-align:center;` + mailLabel + `">Ticket ` + html.EscapeString(t.Number) + `</p>`)
	writeMailClosing(&b, brand, w.Tagline)
	b.WriteString(mailClose)
	text := "◆\n" + brand + "\n\n" + strings.TrimSpace(words.Title+"\n\n"+words.Body) + "\n\nTicket: " + t.Number +
		"\n\n◆\nThank you for choosing " + brand + ".\n" + w.Tagline + "\n"
	return Letter{To: t.Email, Subject: words.Subject, Text: text, HTML: b.String(), ReplyTo: w.CareEmail}
}
