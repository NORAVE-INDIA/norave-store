package people

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// PGStore keeps people and their lists in the commerce schema.
type PGStore struct{ Pool *pgxpool.Pool }

// InTx runs fn in one transaction.
func (s PGStore) InTx(ctx context.Context, fn func(Tx) error) error {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(pgTx{q: dbq.New(tx)}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

type pgTx struct{ q *dbq.Queries }

func uid(s string) pgtype.UUID {
	u, _ := visits.ParseUUID(s)
	return u
}

func person(id pgtype.UUID, phone *string, email string) Person {
	p := Person{ID: visits.FormatUUID(id), Email: email}
	if phone != nil {
		p.Phone = *phone
	}
	return p
}

func (t pgTx) FindList(ctx context.Context, kind, slug string) (List, bool, error) {
	if kind == KindSignup {
		found, err := t.q.FindSignupPage(ctx, slug)
		if err != nil {
			return List{}, false, fmt.Errorf("find signup page: %w", err)
		}
		return List{Open: true}, found, nil
	}
	if kind == KindCollection {
		row, err := t.q.FindJoinableCollection(ctx, slug)
		if errors.Is(err, pgx.ErrNoRows) {
			return List{}, false, nil
		}
		if err != nil {
			return List{}, false, fmt.Errorf("find collection: %w", err)
		}
		return List{ID: visits.FormatUUID(row.ID), Open: row.Open}, true, nil
	}
	if kind == KindSize {
		id, ok := visits.ParseUUID(slug)
		if !ok {
			return List{}, false, nil
		}
		row, err := t.q.FindJoinableSize(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return List{}, false, nil
		}
		if err != nil {
			return List{}, false, fmt.Errorf("find size: %w", err)
		}
		return List{ID: visits.FormatUUID(row.ID), Open: row.Open, Page: row.Slug}, true, nil
	}
	row, err := t.q.FindJoinableProduct(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return List{}, false, nil
	}
	if err != nil {
		return List{}, false, fmt.Errorf("find product: %w", err)
	}
	return List{ID: visits.FormatUUID(row.ID), Open: listOpen(row.SellState, row.Taking)}, true, nil
}

func (t pgTx) PersonByContact(ctx context.Context, c Contact) (Person, bool, error) {
	if c.Kind == Email {
		row, err := t.q.GetCustomerByEmail(ctx, c.Value)
		if errors.Is(err, pgx.ErrNoRows) {
			return Person{}, false, nil
		}
		if err != nil {
			return Person{}, false, fmt.Errorf("find person: %w", err)
		}
		return person(row.ID, row.Phone, row.Email), true, nil
	}
	row, err := t.q.GetCustomerByPhone(ctx, c.Value)
	if errors.Is(err, pgx.ErrNoRows) {
		return Person{}, false, nil
	}
	if err != nil {
		return Person{}, false, fmt.Errorf("find person: %w", err)
	}
	return person(row.ID, row.Phone, row.Email), true, nil
}

func (t pgTx) PersonByToken(ctx context.Context, hash []byte) (Person, bool, error) {
	row, err := t.q.GetCustomerByToken(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Person{}, false, nil
	}
	if err != nil {
		return Person{}, false, fmt.Errorf("find person by token: %w", err)
	}
	return person(row.ID, row.Phone, row.Email), true, nil
}

func (t pgTx) PersonByID(ctx context.Context, id string) (Person, bool, error) {
	u, ok := visits.ParseUUID(id)
	if !ok {
		return Person{}, false, nil
	}
	row, err := t.q.GetCustomerByID(ctx, u)
	if errors.Is(err, pgx.ErrNoRows) {
		return Person{}, false, nil
	}
	if err != nil {
		return Person{}, false, fmt.Errorf("find signed in person: %w", err)
	}
	p := person(row.ID, row.Phone, row.Email)
	p.ContactOK = row.ContactOk
	return p, true, nil
}

func (t pgTx) AgreeAsShopper(ctx context.Context, sessionHash []byte, words string) error {
	if _, err := t.q.AgreeAsShopper(ctx, dbq.AgreeAsShopperParams{TokenHash: sessionHash, Words: words}); err != nil {
		return fmt.Errorf("record agreement: %w", err)
	}
	return nil
}

func (t pgTx) AddConsent(ctx context.Context, personID, channel, place, words, kind, listID string) error {
	p := dbq.InsertConsentParams{CustomerID: uid(personID), Channel: channel, Place: place, Words: words}
	if kind != "" {
		p.ListKind, p.ListID = &kind, uid(listID)
	}
	if err := t.q.InsertConsent(ctx, p); err != nil {
		return fmt.Errorf("record the choice: %w", err)
	}
	return nil
}

func (t pgTx) AddPerson(ctx context.Context, c Contact, firstVisit string) (Person, bool, error) {
	p := dbq.InsertCustomerParams{}
	if c.Kind == Email {
		p.Email = c.Value
	} else {
		v := c.Value
		p.Phone = &v
	}
	if firstVisit != "" {
		p.FirstVisitID = uid(firstVisit)
	}
	row, err := t.q.InsertCustomer(ctx, p)
	if errors.Is(err, pgx.ErrNoRows) {
		// Someone took these details a moment ago: that is the same person.
		got, ok, err := t.PersonByContact(ctx, c)
		if err != nil {
			return Person{}, false, err
		}
		if !ok {
			return Person{}, false, errors.New("person vanished after a conflict")
		}
		return got, false, nil
	}
	if err != nil {
		return Person{}, false, fmt.Errorf("save person: %w", err)
	}
	return person(row.ID, row.Phone, row.Email), true, nil
}

func (t pgTx) AddJoin(ctx context.Context, personID, kind, listID, visitID string, toldOK bool) (bool, error) {
	p := dbq.InsertListJoinParams{CustomerID: uid(personID), ListKind: kind, ListID: uid(listID), ToldOk: toldOK}
	if visitID != "" {
		p.VisitID = uid(visitID)
	}
	n, err := t.q.InsertListJoin(ctx, p)
	if err != nil {
		return false, fmt.Errorf("save join: %w", err)
	}
	if n == 0 && toldOK {
		if err := t.q.MarkJoinToldOK(ctx, dbq.MarkJoinToldOKParams{CustomerID: uid(personID), ListKind: kind, ListID: uid(listID)}); err != nil {
			return false, fmt.Errorf("save yes to this list: %w", err)
		}
	}
	return n > 0, nil
}

func (t pgTx) AddToken(ctx context.Context, personID string, hash []byte, expires time.Time) error {
	if err := t.q.RemoveExpiredCustomerTokens(ctx, uid(personID)); err != nil {
		return fmt.Errorf("tidy tokens: %w", err)
	}
	err := t.q.InsertCustomerToken(ctx, dbq.InsertCustomerTokenParams{
		TokenHash: hash, CustomerID: uid(personID), ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
	})
	if err != nil {
		return fmt.Errorf("save token: %w", err)
	}
	if err := t.q.KeepNewestCustomerTokens(ctx, dbq.KeepNewestCustomerTokensParams{CustomerID: uid(personID), Keep: MaxTokensPerPerson}); err != nil {
		return fmt.Errorf("limit tokens: %w", err)
	}
	return nil
}

func (t pgTx) DropToken(ctx context.Context, hash []byte) error {
	if err := t.q.RemoveCustomerToken(ctx, hash); err != nil {
		return fmt.Errorf("drop token: %w", err)
	}
	return nil
}

func (t pgTx) LinkVisitor(ctx context.Context, visitorID, personID string) error {
	if err := t.q.LinkCustomerVisitor(ctx, dbq.LinkCustomerVisitorParams{VisitorID: visitorID, CustomerID: uid(personID)}); err != nil {
		return fmt.Errorf("link visitor: %w", err)
	}
	return nil
}

func (t pgTx) VisitKnown(ctx context.Context, visitID string) (bool, error) {
	known, err := t.q.VisitKnown(ctx, uid(visitID))
	if err != nil {
		return false, fmt.Errorf("find visit: %w", err)
	}
	return known, nil
}

func (t pgTx) AddJoinEvent(ctx context.Context, visitID, kind, slug string, at time.Time) error {
	path := pagePath(kind, slug)
	props := fmt.Sprintf(`{"list":%q,"slug":%q}`, kind, slug)
	name := "list_join"
	if kind == KindSignup {
		name = "signup"
	}
	if err := t.q.InsertVisitEvent(ctx, dbq.InsertVisitEventParams{
		VisitID: uid(visitID), Name: name, Path: &path, Props: []byte(props),
		OccurredAt: pgtype.Timestamptz{Time: at, Valid: true},
	}); err != nil {
		return fmt.Errorf("save join event: %w", err)
	}
	if err := t.q.TouchVisit(ctx, dbq.TouchVisitParams{ID: uid(visitID), LastAt: pgtype.Timestamptz{Time: at, Valid: true}}); err != nil {
		return fmt.Errorf("update visit: %w", err)
	}
	return nil
}

// listOpen reports whether a product's Notify me list takes joins: while it is Notify me, and while it is Pre-order
// with no batch taking reservations (so shoppers can ask to hear when the next batch opens).
func listOpen(sellState string, taking bool) bool {
	return sellState == "notify" || (sellState == "preorder" && !taking)
}

func (t pgTx) AgreeOffers(ctx context.Context, personID, words string) error {
	if _, err := t.q.SignupOffers(ctx, dbq.SignupOffersParams{CustomerID: uid(personID), Words: words}); err != nil {
		return fmt.Errorf("save offers yes: %w", err)
	}
	return nil
}

func (t pgTx) MarkSignup(ctx context.Context, personID, page string) (first, wasYes bool, err error) {
	r, err := t.q.MarkCustomerSignup(ctx, dbq.MarkCustomerSignupParams{ID: uid(personID), Page: page})
	if err != nil {
		return false, false, fmt.Errorf("save signup page: %w", err)
	}
	return r.First, r.WasYes, nil
}
