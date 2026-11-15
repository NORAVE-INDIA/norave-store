package people

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// The two kinds of list.
const (
	KindProduct    = "product"
	KindCollection = "collection"
)

// Answers the website turns into words. The handler maps each to a status and a code.
var (
	ErrContactNeeded = errors.New("contact needed")
	ErrListNotFound  = errors.New("list not found")
	ErrListClosed    = errors.New("list closed")
	ErrBadContact    = errors.New("bad contact")
)

// yearOfTap is how long one tap lasts with Allow. Without it a token ends at midnight IST.
const yearOfTap = 365 * 24 * time.Hour

var (
	slugRe  = regexp.MustCompile(`^[a-z0-9-]{1,120}$`)
	tokenRe = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	ist     = time.FixedZone("IST", 5*3600+30*60)
)

// Request is the body of POST /v1/notify.
type Request struct {
	List    ListRef `json:"list"`
	Contact string  `json:"contact"`
	Token   string  `json:"token"`
	Visit   string  `json:"visit"`
	Visitor string  `json:"visitor"`
	Consent string  `json:"consent"`
	Website string  `json:"website"`
}

// ListRef names a product or collection by its address word.
type ListRef struct {
	Kind string `json:"kind"`
	Slug string `json:"slug"`
}

// Result is what a join answers.
type Result struct {
	Joined  bool   `json:"joined"`
	Already bool   `json:"already"`
	Contact string `json:"contact"`
	Token   string `json:"token"`
	// Saved is false only for a filled honeypot: nothing was kept, and the website is told 202.
	Saved bool `json:"-"`
}

// List is a product or collection found for a join.
type List struct {
	ID   string
	Open bool // a product in Notify me, or a collection with nothing to reserve or buy
}

// Person is a customer row as the join reads it.
type Person struct {
	ID    string
	Phone string
	Email string
}

// Contact of a person for the thank you line: the number when there is one, else the email.
func (p Person) contact() Contact {
	if p.Phone != "" {
		return Contact{Kind: Phone, Value: p.Phone}
	}
	return Contact{Kind: Email, Value: p.Email}
}

// Tx is the work of one join, inside one transaction.
type Tx interface {
	FindList(ctx context.Context, kind, slug string) (List, bool, error)
	PersonByContact(ctx context.Context, c Contact) (Person, bool, error)
	PersonByToken(ctx context.Context, hash []byte) (Person, bool, error)
	// AddPerson makes the person, or returns the one who took the details a moment ago.
	AddPerson(ctx context.Context, c Contact, firstVisit string) (Person, error)
	MarkContactOK(ctx context.Context, personID string) error
	// AddJoin returns true when the join is new.
	AddJoin(ctx context.Context, personID, kind, listID, visitID string) (bool, error)
	AddToken(ctx context.Context, personID string, hash []byte, expires time.Time) error
	DropToken(ctx context.Context, hash []byte) error
	LinkVisitor(ctx context.Context, visitorID, personID string) error
	VisitKnown(ctx context.Context, visitID string) (bool, error)
	// AddJoinEvent writes the list_join event into the visit: the list and its word, never the person.
	AddJoinEvent(ctx context.Context, visitID, kind, slug string, at time.Time) error
}

// Store runs fn in one transaction, committed only when fn returns nil.
type Store interface {
	InTx(ctx context.Context, fn func(Tx) error) error
}

// Service joins lists.
type Service struct {
	Store Store
	Now   func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

// HashToken is how a one tap token is kept: its SHA-256.
func HashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

func newToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("make token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// TokenExpiry is when a new token stops working: a year with Allow, otherwise midnight IST.
func TokenExpiry(now time.Time, consent string) time.Time {
	if consent == "all" {
		return now.Add(yearOfTap)
	}
	n := now.In(ist)
	return time.Date(n.Year(), n.Month(), n.Day()+1, 0, 0, 0, 0, ist).UTC()
}

func pagePath(kind, slug string) string {
	if kind == KindCollection {
		return "/collections/" + slug
	}
	return "/products/" + slug
}

// Join puts a person on a list. A typed contact finds or makes the person; with none, the token does. The person,
// the join, the one tap token, the device link and the list_join event are saved together or not at all.
func (s *Service) Join(ctx context.Context, req Request) (Result, error) {
	if req.Website != "" {
		return Result{}, nil // a robot filled the hidden field: nothing is kept
	}
	if (req.List.Kind != KindProduct && req.List.Kind != KindCollection) || !slugRe.MatchString(req.List.Slug) {
		return Result{}, ErrListNotFound
	}
	var typed Contact
	hasTyped := req.Contact != ""
	if hasTyped {
		c, ok := ParseContact(req.Contact)
		if !ok {
			return Result{}, ErrBadContact
		}
		typed = c
	}
	token := ""
	if tokenRe.MatchString(req.Token) {
		token = req.Token
	}
	if !hasTyped && token == "" {
		return Result{}, ErrContactNeeded
	}
	now := s.now()
	visit, visitor := "", ""
	if id, ok := visits.ParseUUID(req.Visit); ok {
		visit = visits.FormatUUID(id)
	}
	if req.Consent == "all" && visits.ValidVisitor(req.Visitor) {
		visitor = req.Visitor
	}
	var out Result
	err := s.Store.InTx(ctx, func(tx Tx) error {
		out = Result{Saved: true}
		list, found, err := tx.FindList(ctx, req.List.Kind, req.List.Slug)
		if err != nil {
			return err
		}
		if !found {
			return ErrListNotFound
		}
		if !list.Open {
			return ErrListClosed
		}
		if visit != "" {
			if known, err := tx.VisitKnown(ctx, visit); err != nil {
				return err
			} else if !known {
				visit = ""
			}
		}
		person, err := s.person(ctx, tx, hasTyped, typed, token, visit)
		if err != nil {
			return err
		}
		if err := tx.MarkContactOK(ctx, person.ID); err != nil {
			return err
		}
		fresh, err := tx.AddJoin(ctx, person.ID, req.List.Kind, list.ID, visit)
		if err != nil {
			return err
		}
		out.Joined, out.Already = true, !fresh
		out.Contact = person.contact().Masked()
		if hasTyped {
			// A typed contact always makes a new token; the one this browser held (maybe another person's) goes.
			if token != "" {
				if err := tx.DropToken(ctx, HashToken(token)); err != nil {
					return err
				}
			}
			if out.Token, err = newToken(); err != nil {
				return err
			}
			if err := tx.AddToken(ctx, person.ID, HashToken(out.Token), TokenExpiry(now, req.Consent)); err != nil {
				return err
			}
		}
		if visitor != "" {
			if err := tx.LinkVisitor(ctx, visitor, person.ID); err != nil {
				return err
			}
		}
		if fresh && visit != "" {
			return tx.AddJoinEvent(ctx, visit, req.List.Kind, req.List.Slug, now)
		}
		return nil
	})
	if err != nil {
		return Result{}, err
	}
	slog.InfoContext(ctx, "Someone joined a list", "kind", req.List.Kind, "list", req.List.Slug, "already", out.Already, "one_tap", !hasTyped)
	return out, nil
}

// person finds the person by the typed contact, else by the token, or makes one for a new contact.
func (s *Service) person(ctx context.Context, tx Tx, hasTyped bool, typed Contact, token, visit string) (Person, error) {
	if !hasTyped {
		p, ok, err := tx.PersonByToken(ctx, HashToken(token))
		if err != nil {
			return Person{}, err
		}
		if !ok {
			return Person{}, ErrContactNeeded
		}
		return p, nil
	}
	p, ok, err := tx.PersonByContact(ctx, typed)
	if err != nil || ok {
		return p, err
	}
	return tx.AddPerson(ctx, typed, visit)
}
