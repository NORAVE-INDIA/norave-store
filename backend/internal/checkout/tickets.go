package checkout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Help with this order (S10a1-3, ACCOUNT-FEATURES-PLAN item 4). A shopper opens a ticket on one of their own orders:
// what happened and a message. The ticket number shows at once and comes by email, the acknowledgement the E-Commerce
// Rules ask for within 48 hours. The team replies, writes notes and closes it from Mission Control through the
// internal routes; every reply and the close are emailed and show on the order page. The team's notes never do.

// Kinds of ticket email, sent like the order emails.
const (
	MailTicketOpened = "ticket_opened"
	MailTicketReply  = "ticket_reply"
	MailTicketClosed = "ticket_closed"
)

// TicketsPerDay is how many tickets one shopper may open in a day, across their orders.
const TicketsPerDay = 5

// MaxTicketWords is the longest message, the shopper's or the team's.
const MaxTicketWords = 2000

var (
	// ErrTooManyTickets means the shopper reached TicketsPerDay.
	ErrTooManyTickets = errors.New("checkout: too many tickets today")
	// ErrTicketClosed means the ticket is closed: a new one is needed.
	ErrTicketClosed = errors.New("checkout: this ticket is closed")
)

// ticketTopics are what can have happened, by key, in the shopper's words.
var ticketTopics = map[string]string{
	"not_arrived":   "Not arrived",
	"damaged":       "Damaged or wrong piece",
	"size":          "Size exchange",
	"cancel_change": "Cancel or change",
	"other":         "Something else",
}

// Ticket is one ticket on an order as its owner sees it: never the team's notes.
type Ticket struct {
	Number   string          `json:"number"`
	Topic    string          `json:"topic"`
	State    string          `json:"state"` // open, answered or closed
	Outcome  string          `json:"outcome"`
	OpenedAt time.Time       `json:"opened_at"`
	ClosedAt *time.Time      `json:"closed_at"`
	Messages []TicketMessage `json:"messages"`
}

// TicketMessage is one message of a ticket: the shopper's or the team's.
type TicketMessage struct {
	Author string    `json:"author"` // shopper or team
	Body   string    `json:"body"`
	At     time.Time `json:"at"`
}

// TicketRequest is Help with this order: what happened and the message.
type TicketRequest struct {
	Topic string `json:"topic" validate:"required,max=20"`
	Body  string `json:"body" validate:"required,max=8000"`
}

// TicketReply is the shopper's answer on an open ticket.
type TicketReply struct {
	Body string `json:"body" validate:"required,max=8000"`
}

// ticketMail is what a ticket email says beyond the order: the ticket's number, the team's reply, the outcome.
type ticketMail struct {
	Number, Reply, Outcome string
}

// ticketWords cleans a message: control characters become spaces except line breaks, the ends are trimmed. false when
// it is empty or longer than MaxTicketWords.
func ticketWords(s string) (string, bool) {
	s = strings.Map(func(r rune) rune {
		if r == '\n' {
			return r
		}
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, strings.ReplaceAll(s, "\r\n", "\n"))
	s = strings.TrimSpace(s)
	return s, s != "" && utf8.RuneCountInString(s) <= MaxTicketWords
}

// OpenTicket opens a ticket on one of the shopper's own orders and answers the order as it is now.
func (b *Book) OpenTicket(ctx context.Context, token, number string, req TicketRequest) (OrderPage, error) {
	body, ok := ticketWords(req.Body)
	if _, known := ticketTopics[req.Topic]; !known || !ok {
		return OrderPage{}, ErrBadRequest
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	ticket, err := b.Records.OpenTicket(ctx, sh.CustomerID, id, req.Topic, body, b.now().Add(-24*time.Hour))
	if err != nil {
		return OrderPage{}, err
	}
	slog.InfoContext(ctx, "Help asked on an order, ticket opened", "ticket", ticket, "order", number, "topic", req.Topic)
	b.notify(ctx, id, MailTicketOpened)
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// ReplyTicket adds the shopper's answer to one of their open tickets; it goes back to the team.
func (b *Book) ReplyTicket(ctx context.Context, token, number, ticket string, req TicketReply) (OrderPage, error) {
	body, ok := ticketWords(req.Body)
	if !ok {
		return OrderPage{}, ErrBadRequest
	}
	sh, id, number, err := b.ownOrder(ctx, token, number)
	if err != nil {
		return OrderPage{}, err
	}
	if err := b.Records.ShopperMessage(ctx, id, strings.ToUpper(strings.TrimSpace(ticket)), body); err != nil {
		return OrderPage{}, err
	}
	slog.InfoContext(ctx, "The shopper answered on a ticket", "ticket", ticket, "order", number)
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// TeamTicket is Mission Control's reply, note or close on a ticket. Actor is "mc:" and the staff id; text is the
// reply, the note or the outcome. A reply and a close are emailed to the shopper; a note never is.
func (b *Book) TeamTicket(ctx context.Context, ticketID, action, actor, text string) error {
	text, ok := ticketWords(text)
	if !uuidRe.MatchString(ticketID) || !actorRe.MatchString(actor) || !ok || (action == "close" && utf8.RuneCountInString(text) > 500) {
		return ErrBadRequest
	}
	var mail string
	switch action {
	case "reply":
		mail = MailTicketReply
	case "close":
		mail = MailTicketClosed
	case "note":
	default:
		return ErrBadRequest
	}
	orderID, number, err := b.Records.TeamTicket(ctx, ticketID, action, actor, text)
	if err != nil {
		return err
	}
	slog.InfoContext(ctx, "The team wrote on a ticket", "ticket", number, "step", action)
	switch {
	case mail == "":
	case orderID == "":
		b.notifyQuestion(ctx, ticketID, strings.Replace(mail, "ticket_", "question_", 1))
	default:
		b.notify(ctx, orderID, mail)
	}
	return nil
}

// OpenTicket implements Records: under the shopper's daily limit, the ticket and its first message together.
func (s PGStore) OpenTicket(ctx context.Context, customerID, orderID, topic, body string, since time.Time) (string, error) {
	var number string
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		// One new ticket at a time per shopper, so the daily limit holds even across two orders at once.
		if err := q.LockShopperTickets(ctx, uid(customerID)); err != nil {
			return fmt.Errorf("lock tickets: %w", err)
		}
		n, err := q.TicketsOpenedSince(ctx, dbq.TicketsOpenedSinceParams{CustomerID: uid(customerID), Since: pgtype.Timestamptz{Time: since, Valid: true}})
		if err != nil {
			return fmt.Errorf("count tickets: %w", err)
		}
		if n >= TicketsPerDay {
			return ErrTooManyTickets
		}
		t, err := q.OpenTicket(ctx, dbq.OpenTicketParams{OrderID: uid(orderID), Topic: topic})
		if err != nil {
			return fmt.Errorf("open ticket: %w", err)
		}
		number = t.Number
		return q.AddTicketMessage(ctx, dbq.AddTicketMessageParams{TicketID: t.ID, Author: "shopper", Actor: "", Body: body})
	})
	return number, err
}

// ShopperMessage implements Records: the shopper's answer on an open ticket of the order.
func (s PGStore) ShopperMessage(ctx context.Context, orderID, number, body string) error {
	return s.inTx(ctx, func(q *dbq.Queries) error {
		t, err := q.OrderTicketByNumber(ctx, dbq.OrderTicketByNumberParams{OrderID: uid(orderID), Number: number})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read ticket: %w", err)
		}
		if t.State == "closed" {
			return ErrTicketClosed
		}
		if err := q.AddTicketMessage(ctx, dbq.AddTicketMessageParams{TicketID: t.ID, Author: "shopper", Actor: "", Body: body}); err != nil {
			return fmt.Errorf("add message: %w", err)
		}
		return q.SetTicketState(ctx, dbq.SetTicketStateParams{ID: t.ID, State: "open", Outcome: ""})
	})
}

// TeamTicket implements Records: the team's reply, note or close, answering the ticket's order and number.
func (s PGStore) TeamTicket(ctx context.Context, ticketID, action, actor, text string) (string, string, error) {
	var orderID, number string
	err := s.inTx(ctx, func(q *dbq.Queries) error {
		t, err := q.TicketForTeam(ctx, uid(ticketID))
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read ticket: %w", err)
		}
		number = t.Number
		if t.OrderID.Valid {
			orderID = idOf(t.OrderID)
		}
		if t.State == "closed" && action != "note" {
			return ErrTicketClosed
		}
		switch action {
		case "reply":
			if err := q.AddTicketMessage(ctx, dbq.AddTicketMessageParams{TicketID: uid(ticketID), Author: "team", Actor: actor, Body: text}); err != nil {
				return fmt.Errorf("add reply: %w", err)
			}
			return q.SetTicketState(ctx, dbq.SetTicketStateParams{ID: uid(ticketID), State: "answered", Outcome: ""})
		case "note":
			return q.AddTicketMessage(ctx, dbq.AddTicketMessageParams{TicketID: uid(ticketID), Author: "note", Actor: actor, Body: text})
		}
		return q.SetTicketState(ctx, dbq.SetTicketStateParams{ID: uid(ticketID), State: "closed", Outcome: text})
	})
	return orderID, number, err
}

// tickets reads the tickets of one order with their conversation, as its owner sees them.
func (s PGStore) tickets(ctx context.Context, orderID string) ([]Ticket, error) {
	rows, err := s.q().OrderTickets(ctx, uid(orderID))
	if err != nil || len(rows) == 0 {
		return []Ticket{}, err
	}
	msgs, err := s.q().OrderTicketMessages(ctx, uid(orderID))
	if err != nil {
		return nil, fmt.Errorf("read ticket messages: %w", err)
	}
	byID := map[string][]TicketMessage{}
	for _, m := range msgs {
		byID[idOf(m.TicketID)] = append(byID[idOf(m.TicketID)], TicketMessage{Author: m.Author, Body: m.Body, At: m.CreatedAt.Time})
	}
	out := make([]Ticket, 0, len(rows))
	for _, r := range rows {
		out = append(out, Ticket{Number: r.Number, Topic: r.Topic, State: r.State, Outcome: r.Outcome, OpenedAt: r.OpenedAt.Time,
			ClosedAt: timeOrNil(r.ClosedAt), Messages: byID[idOf(r.ID)]})
	}
	return out, nil
}

// ticketForMail is the ticket a ticket email is about, chosen by the email's kind (TicketForMail).
func (s PGStore) ticketForMail(ctx context.Context, orderID, kind string) (*ticketMail, error) {
	r, err := s.q().TicketForMail(ctx, dbq.TicketForMailParams{OrderID: uid(orderID), Kind: kind})
	if err != nil {
		return nil, fmt.Errorf("read ticket for email: %w", err)
	}
	return &ticketMail{Number: r.Number, Reply: r.Reply, Outcome: r.Outcome}, nil
}
