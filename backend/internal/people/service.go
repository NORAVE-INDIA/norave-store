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
	"slices"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// The kinds of list. A signup is the Notify me form for every new batch on a page (its slug is the page's address
// word, "home" for the home page): it has no list row and no join, only the person and their yes to every batch.
// A size's list (G3) is for one sold out size of a Ready to ship piece; its slug is the size's variant id.
const (
	KindProduct    = "product"
	KindCollection = "collection"
	KindSize       = "variant"
	KindSignup     = "signup"
)

// Answers the website turns into words. The handler maps each to a status and a code.
var (
	ErrContactNeeded = errors.New("contact needed")
	ErrListNotFound  = errors.New("list not found")
	ErrListClosed    = errors.New("list closed")
	ErrBadContact    = errors.New("bad contact")
)

// MaxTokensPerPerson is how many one tap tokens a person keeps, the newest ones. More than that is a browser per
// token for a handful of devices, or someone piling tokens up.
const MaxTokensPerPerson = 5

// yearOfTap is how long one tap lasts with Allow. Without it a token ends at midnight IST.
const yearOfTap = 365 * 24 * time.Hour

var (
	slugRe  = regexp.MustCompile(`^[a-z0-9-]{1,120}$`)
	tokenRe = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
	ist     = time.FixedZone("IST", 5*3600+30*60)
)

// Request is the body of POST /v1/notify.
type Request struct {
	List     ListRef `json:"list"`
	Contact  string  `json:"contact"`
	Token    string  `json:"token"`
	Visit    string  `json:"visit"`
	Visitor  string  `json:"visitor"`
	Consent  string  `json:"consent"`
	Honeypot string  `json:"nv_hp_x"`
	// Session is a signed in shopper's session token, from the website's server (a header, never the body).
	Session string `json:"-"`
	// BatchEmails: a signed in shopper ticked "Also email me when any new batch opens" beside Notify me.
	BatchEmails bool `json:"batch_emails"`
	// Words is what the form showed (its line); BoxWords is the batch box's label and hint (Phase 6a).
	Words    string `json:"words"`
	BoxWords string `json:"box_words"`
	// Offers: a signup form's offers box was ticked; OffersWords are the box's words (step 15g). Only a signup uses it.
	Offers      bool   `json:"offers"`
	OffersWords string `json:"offers_words"`
}

// noWords stands in the choice record when a page (an old copy still open in a browser) sent no words.
const noWords = "The page did not send the words it showed."

func wordsOr(w string) string {
	// The database refuses a NUL in text, so one sent by a page would fail the whole join.
	if w = strings.TrimSpace(strings.ReplaceAll(w, "\x00", "")); w != "" {
		return w
	}
	return noWords
}

// ListRef names a product or collection by its address word.
type ListRef struct {
	Kind string `json:"kind"`
	Slug string `json:"slug"`
}

// Result is what a join answers.
type Result struct {
	Joined bool `json:"joined"`
	// Already is for the log line only. The answer never says whether a number or email was on the list before,
	// so nobody can use a join to find out who has joined.
	Already bool `json:"-"`
	// Contact is the masked form of what was typed. A one tap join has none: nothing was typed.
	Contact string `json:"contact,omitempty"`
	// Token is the one tap token. It only lets a browser join lists again without typing. It is never proof of
	// who someone is: anyone can type a stranger's number and receive a token for that person, so sign in (S8b)
	// and orders (S9) must never accept it.
	Token string `json:"token,omitempty"`
	// Saved is false only for a filled honeypot: nothing was kept, and the website is told 202.
	Saved bool `json:"-"`
}

// List is a product or collection found for a join.
type List struct {
	ID   string
	Open bool // a product in Notify me, a sold out size, or a collection with nothing to reserve or buy
	// Page is the piece's address word when the list is for one of its sizes, else "".
	Page string
}

// Person is a customer row as the join reads it. ContactOK is read only for a signed in shopper (S8b-3).
type Person struct {
	ID        string
	Phone     string
	Email     string
	ContactOK bool
}

// Tx is the work of one join, inside one transaction.
type Tx interface {
	FindList(ctx context.Context, kind, slug string) (List, bool, error)
	PersonByContact(ctx context.Context, c Contact) (Person, bool, error)
	PersonByToken(ctx context.Context, hash []byte) (Person, bool, error)
	// PersonByID is the signed in shopper (S8b-3).
	PersonByID(ctx context.Context, id string) (Person, bool, error)
	// AgreeAsShopper records that the signed in shopper holding this session agreed to emails about every new batch.
	AgreeAsShopper(ctx context.Context, sessionHash []byte, words string) error
	// AddConsent keeps a yes in the choice record: channel list (kind and listID set) or new_batches (Phase 6a).
	AddConsent(ctx context.Context, personID, channel, place, words, kind, listID string) error
	// AddPerson makes the person (agreed to be contacted, because the form says how the details are used), or
	// returns the one who took the details a moment ago with created false. Only a made person gets contact_ok.
	AddPerson(ctx context.Context, c Contact, firstVisit string) (p Person, created bool, err error)
	// MarkSignup keeps a signup form's yes on the person: agreed to be contacted again, and the page, once. wasYes says
	// they had already said yes to every new batch before this signup. The first bool is true when it
	// was their first signup.
	MarkSignup(ctx context.Context, personID, page string) (first, wasYes bool, err error)
	// AgreeOffers keeps a signup's ticked offers box: the yes to offers and its record, in one step (step 15g).
	AgreeOffers(ctx context.Context, personID, words string) error
	// AddJoin returns true when the join is new. toldOK keeps a signed in shopper's yes to being told about this list.
	AddJoin(ctx context.Context, personID, kind, listID, visitID string, toldOK bool) (bool, error)
	AddToken(ctx context.Context, personID string, hash []byte, expires time.Time) error
	DropToken(ctx context.Context, hash []byte) error
	LinkVisitor(ctx context.Context, visitorID, personID string) error
	VisitKnown(ctx context.Context, visitID string) (bool, error)
	// AddJoinEvent writes the list_join event into the visit (a signup event for a signup, so Demand's join counts stay
	// pieces only): the list and its word, never the person.
	AddJoinEvent(ctx context.Context, visitID, kind, slug string, at time.Time) error
}

// Store runs fn in one transaction, committed only when fn returns nil.
type Store interface {
	InTx(ctx context.Context, fn func(Tx) error) error
}

// Service joins lists. Who names the account a session token belongs to ("" when signed out); without it nobody is
// signed in.
type Service struct {
	Store Store
	Now   func() time.Time
	Who   func(ctx context.Context, token string) (string, error)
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
	if kind == KindSignup {
		if slug == "home" {
			return "/"
		}
		return "/pages/" + slug
	}
	if kind == KindCollection {
		return "/collections/" + slug
	}
	return "/products/" + slug
}

// Join puts a person on a list. A typed contact finds or makes the person; with none, the token does. The person,
// the join, the one tap token, the device link and the list_join event are saved together or not at all.
func (s *Service) Join(ctx context.Context, req Request) (Result, error) {
	if req.Honeypot != "" {
		return Result{}, nil // a robot filled the hidden field: nothing is kept
	}
	if !slices.Contains([]string{KindProduct, KindCollection, KindSize, KindSignup}, req.List.Kind) || !slugRe.MatchString(req.List.Slug) {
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
	account := ""
	if !hasTyped && s.Who != nil && req.Session != "" {
		id, err := s.Who(ctx, req.Session)
		if err != nil {
			return Result{}, err
		}
		account = id
	}
	if !hasTyped && token == "" && account == "" {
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
		signup := req.List.Kind == KindSignup
		// A signup's "list" is its page, which must be a real one; it is always open.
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
		var (
			person  Person
			created bool
		)
		if account != "" {
			// Signed in: one tap with the account itself. No token and no device link (signing in linked the visit).
			p, ok, err := tx.PersonByID(ctx, account)
			if err != nil {
				return err
			}
			if !ok {
				return ErrContactNeeded
			}
			person = p
			if c, ok := ParseContact(p.Email); ok {
				out.Contact = c.Masked()
			}
			// Tapping Notify me says yes to this list only (kept on the join). Every new batch only when they ticked the
			// box; a signup form says it below, for everyone alike.
			if req.BatchEmails && !signup && !p.ContactOK {
				if err := tx.AgreeAsShopper(ctx, HashToken(req.Session), wordsOr(req.BoxWords)); err != nil {
					return err
				}
			}
		} else if person, created, err = s.person(ctx, tx, hasTyped, typed, token, visit); err != nil {
			return err
		}
		// A signup has no join: the person keeps the page. A new person, this browser's own token or the signed in
		// account may sign up; a typed contact that is already known changes nothing, so nobody signs up a stranger.
		fresh := false
		if signup {
			if created || !hasTyped {
				var wasYes bool
				if fresh, wasYes, err = tx.MarkSignup(ctx, person.ID, req.List.Slug); err != nil {
					return err
				}
				// Recorded only when it is a new yes: signing up again, or after saying yes in the account, is none.
				if !wasYes {
					if err := tx.AddConsent(ctx, person.ID, "new_batches", "signup", wordsOr(req.Words), "", ""); err != nil {
						return err
					}
				}
				// The offers box, under the same rule: never for typed details someone else already gave.
				if req.Offers {
					if err := tx.AgreeOffers(ctx, person.ID, wordsOr(req.OffersWords)); err != nil {
						return err
					}
				}
			}
		} else {
			if fresh, err = tx.AddJoin(ctx, person.ID, req.List.Kind, list.ID, visit, account != ""); err != nil {
				return err
			}
			if fresh {
				if err := tx.AddConsent(ctx, person.ID, "list", "notify", wordsOr(req.Words), req.List.Kind, list.ID); err != nil {
					return err
				}
			}
		}
		out.Joined, out.Already = true, !fresh
		if hasTyped {
			out.Contact = typed.Masked() // what was typed, never the person's other contact
			// A token this browser holds for the same person stays; one for anyone else (Not you) goes.
			keep := false
			if token != "" {
				if holder, ok, err := tx.PersonByToken(ctx, HashToken(token)); err != nil {
					return err
				} else if ok && holder.ID == person.ID {
					keep = true
				} else if err := tx.DropToken(ctx, HashToken(token)); err != nil {
					return err
				}
			}
			// A new token only for a person this join made. Typing a number that is already on a list proves
			// nothing about who is typing, so it never earns a token: otherwise a stranger's number would give the
			// typist one tap joins, a device link and a way to push out that person's own tokens.
			if !keep {
				if out.Token, err = newToken(); err != nil {
					return err
				}
				// Only a person this join made gets a working token. Everyone else gets one that works for nobody, so
				// the answer looks the same either way and never says whether the contact was known already.
				if created {
					if err := tx.AddToken(ctx, person.ID, HashToken(out.Token), TokenExpiry(now, req.Consent)); err != nil {
						return err
					}
				}
			}
		}
		// A visitor number is tied only to a person this browser made or already holds a token for. A typed
		// contact that belongs to an existing person never takes over that person's device link.
		if visitor != "" && account == "" && (created || !hasTyped) {
			if err := tx.LinkVisitor(ctx, visitor, person.ID); err != nil {
				return err
			}
		}
		if fresh && visit != "" {
			if list.Page != "" {
				return tx.AddJoinEvent(ctx, visit, KindProduct, list.Page, now) // Demand counts it for the piece
			}
			return tx.AddJoinEvent(ctx, visit, req.List.Kind, req.List.Slug, now)
		}
		return nil
	})
	if err != nil {
		return Result{}, err
	}
	slog.InfoContext(ctx, "Someone joined a list", "kind", req.List.Kind, "list", req.List.Slug, "already", out.Already, "one_tap", !hasTyped, "account", account != "", "offers", req.Offers && req.List.Kind == KindSignup)
	return out, nil
}

// person finds the person by the typed contact, else by the token, or makes one for a new contact.
func (s *Service) person(ctx context.Context, tx Tx, hasTyped bool, typed Contact, token, visit string) (p Person, created bool, err error) {
	if !hasTyped {
		p, ok, err := tx.PersonByToken(ctx, HashToken(token))
		if err != nil {
			return Person{}, false, err
		}
		if !ok {
			return Person{}, false, ErrContactNeeded
		}
		return p, false, nil
	}
	p, ok, err := tx.PersonByContact(ctx, typed)
	if err != nil || ok {
		return p, false, err
	}
	return tx.AddPerson(ctx, typed, visit)
}

// TokenPruner is what the hourly job needs to clear old tokens. *dbq.Queries satisfies it.
type TokenPruner interface {
	RemoveAllExpiredCustomerTokens(ctx context.Context) (int64, error)
}

// PruneTokens removes every one tap token past its time and returns how many went. Safe to run twice.
func PruneTokens(ctx context.Context, q TokenPruner) (int64, error) {
	n, err := q.RemoveAllExpiredCustomerTokens(ctx)
	if err != nil {
		return 0, fmt.Errorf("remove expired tokens: %w", err)
	}
	if n > 0 {
		slog.InfoContext(ctx, "Old one tap tokens removed", "count", n)
	}
	return n, nil
}
