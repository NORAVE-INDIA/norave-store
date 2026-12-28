package bag

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/codes"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
)

// PGStore keeps bags in the commerce schema. MediaBase is the media host the line pictures are built from.
type PGStore struct {
	Pool      *pgxpool.Pool
	MediaBase string
}

// InTx runs fn in one transaction.
func (s PGStore) InTx(ctx context.Context, fn func(Tx) error) error {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(pgTx{q: dbq.New(tx), media: s.MediaBase}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

type pgTx struct {
	q     *dbq.Queries
	media string
}

func uid(s string) pgtype.UUID {
	u, _ := visits.ParseUUID(s)
	return u
}

func nuid(s string) pgtype.UUID {
	if s == "" {
		return pgtype.UUID{}
	}
	return uid(s)
}

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func (t pgTx) BagByKey(ctx context.Context, hash []byte) (string, bool, error) {
	id, err := t.q.GetBagByKey(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("find bag: %w", err)
	}
	return visits.FormatUUID(id), true, nil
}

func (t pgTx) NewBag(ctx context.Context, hash []byte, visit string, expires time.Time) (string, error) {
	id, err := t.q.InsertBag(ctx, dbq.InsertBagParams{KeyHash: hash, VisitID: nuid(visit), ExpiresAt: ts(expires)})
	if err != nil {
		return "", fmt.Errorf("make bag: %w", err)
	}
	return visits.FormatUUID(id), nil
}

func (t pgTx) LockAccount(ctx context.Context, customer string) error {
	if err := t.q.LockAccountBag(ctx, uid(customer)); err != nil {
		return fmt.Errorf("hold account bag: %w", err)
	}
	return nil
}

func (t pgTx) DropExpiredAccountBag(ctx context.Context, customer string) error {
	if err := t.q.DropExpiredAccountBag(ctx, uid(customer)); err != nil {
		return fmt.Errorf("let go of an old account bag: %w", err)
	}
	return nil
}

func (t pgTx) AccountBag(ctx context.Context, customer string) (string, bool, error) {
	id, err := t.q.GetAccountBag(ctx, uid(customer))
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("find account bag: %w", err)
	}
	return visits.FormatUUID(id), true, nil
}

func (t pgTx) NewAccountBag(ctx context.Context, customer, visit string, expires time.Time) (string, error) {
	key, err := newKey()
	if err != nil {
		return "", err
	}
	id, err := t.q.InsertAccountBag(ctx, dbq.InsertAccountBagParams{KeyHash: HashKey(key), CustomerID: uid(customer), VisitID: nuid(visit), ExpiresAt: ts(expires)})
	if err != nil {
		return "", fmt.Errorf("make account bag: %w", err)
	}
	return visits.FormatUUID(id), nil
}

func (t pgTx) AdoptBag(ctx context.Context, bag, customer string) (bool, error) {
	n, err := t.q.AdoptBag(ctx, dbq.AdoptBagParams{ID: uid(bag), CustomerID: uid(customer)})
	if err != nil {
		return false, fmt.Errorf("give bag to account: %w", err)
	}
	return n == 1, nil
}

func (t pgTx) DeleteBag(ctx context.Context, bag string) error {
	if err := t.q.DeleteBag(ctx, uid(bag)); err != nil {
		return fmt.Errorf("remove merged bag: %w", err)
	}
	return nil
}

func (t pgTx) PutLine(ctx context.Context, bag, variant string, quantity int, price int64) error {
	err := t.q.PutBagLine(ctx, dbq.PutBagLineParams{BagID: uid(bag), VariantID: uid(variant), Quantity: int32(quantity), PricePaise: int32(price)}) //nolint:gosec // quantity 1 to 10, price in paise fits
	if err != nil {
		return fmt.Errorf("merge line: %w", err)
	}
	return nil
}

func (t pgTx) HasVariant(ctx context.Context, bag, variant string) (bool, error) {
	ok, err := t.q.BagHasVariant(ctx, dbq.BagHasVariantParams{BagID: uid(bag), VariantID: uid(variant)})
	if err != nil {
		return false, fmt.Errorf("check line: %w", err)
	}
	return ok, nil
}

func (t pgTx) TouchBag(ctx context.Context, id, visit string, expires time.Time) error {
	if err := t.q.TouchBag(ctx, dbq.TouchBagParams{ID: uid(id), VisitID: nuid(visit), ExpiresAt: ts(expires)}); err != nil {
		return fmt.Errorf("touch bag: %w", err)
	}
	return nil
}

func (t pgTx) Variant(ctx context.Context, id string) (Variant, bool, error) {
	r, err := t.q.FindBagVariant(ctx, uid(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Variant{}, false, nil
	}
	if err != nil {
		return Variant{}, false, fmt.Errorf("find size: %w", err)
	}
	return Variant{ID: id, Slug: r.Slug, Size: r.Size, Price: r.PricePaise, Available: int(r.Available), SellState: r.SellState}, true, nil
}

func (t pgTx) CountLines(ctx context.Context, bag string) (int, error) {
	n, err := t.q.CountBagLines(ctx, uid(bag))
	if err != nil {
		return 0, fmt.Errorf("count lines: %w", err)
	}
	return int(n), nil
}

func (t pgTx) AddLine(ctx context.Context, bag, variant string, quantity int, price int64) (LineRef, error) {
	r, err := t.q.AddBagLine(ctx, dbq.AddBagLineParams{BagID: uid(bag), VariantID: uid(variant), Quantity: int32(quantity), PricePaise: int32(price)}) //nolint:gosec // quantity 1 to 10, price in paise fits
	if err != nil {
		return LineRef{}, fmt.Errorf("add line: %w", err)
	}
	return LineRef{ID: visits.FormatUUID(r.ID), Quantity: int(r.Quantity), Before: int(r.QuantityBefore)}, nil
}

func (t pgTx) Line(ctx context.Context, bag, line string) (LineRef, bool, error) {
	r, err := t.q.GetBagLine(ctx, dbq.GetBagLineParams{ID: uid(line), BagID: uid(bag)})
	if errors.Is(err, pgx.ErrNoRows) {
		return LineRef{}, false, nil
	}
	if err != nil {
		return LineRef{}, false, fmt.Errorf("find line: %w", err)
	}
	return LineRef{ID: line, Quantity: int(r.Quantity), Slug: r.Slug, Size: r.Size, SellState: r.SellState, Available: int(r.Available)}, true, nil
}

func (t pgTx) SetQuantity(ctx context.Context, bag, line string, quantity int) (bool, error) {
	n, err := t.q.SetBagLineQuantity(ctx, dbq.SetBagLineQuantityParams{ID: uid(line), BagID: uid(bag), Quantity: int32(quantity)}) //nolint:gosec // 0 to 10
	if err != nil {
		return false, fmt.Errorf("set quantity: %w", err)
	}
	return n == 1, nil
}

func (t pgTx) RemoveLine(ctx context.Context, bag, line string) (bool, error) {
	n, err := t.q.RemoveBagLine(ctx, dbq.RemoveBagLineParams{ID: uid(line), BagID: uid(bag)})
	if err != nil {
		return false, fmt.Errorf("remove line: %w", err)
	}
	return n == 1, nil
}

func (t pgTx) Lines(ctx context.Context, bag string) ([]Row, error) {
	rows, err := t.q.ListBagLines(ctx, uid(bag))
	if err != nil {
		return nil, fmt.Errorf("list lines: %w", err)
	}
	out := make([]Row, 0, len(rows))
	for _, r := range rows {
		row := Row{
			ID: visits.FormatUUID(r.ID), ProductID: r.ProductID, VariantID: visits.FormatUUID(r.VariantID), Quantity: int(r.Quantity),
			PriceAdded: int64(r.PricePaiseAdded), Slug: r.Slug, Name: r.Name, SellState: r.SellState, Size: r.Size, OtherSizes: r.OtherSizes,
			Colour: r.Colour, Price: r.PricePaise, MRP: r.MrpPaise, Available: int(r.Available),
		}
		if r.BatchNumber != nil && (r.SellState == "preorder" || r.SellState == stateBatchFull || r.SellState == stateBatchClosed) {
			row.Batch = &LineBatch{Label: fmt.Sprintf("Batch %02d", *r.BatchNumber)}
			if r.BatchDispatchBy.Valid {
				day := r.BatchDispatchBy.Time.Format(time.DateOnly)
				row.Batch.DispatchBy = &day
			}
		}
		if r.ImageVariants != nil && r.ImageWidth != nil && r.ImageHeight != nil {
			alt := ""
			if r.ImageAlt != nil {
				alt = *r.ImageAlt
			}
			row.Image = catalog.CardImage(t.media, alt, int(*r.ImageWidth), int(*r.ImageHeight), r.ImageVariants)
		}
		out = append(out, row)
	}
	return out, nil
}

func (t pgTx) VisitKnown(ctx context.Context, visit string) (bool, error) {
	ok, err := t.q.VisitKnown(ctx, uid(visit))
	if err != nil {
		return false, fmt.Errorf("check visit: %w", err)
	}
	return ok, nil
}

// AddEvent writes a bag event on the visit, like a Notify me join: the page can never send these itself.
func (t pgTx) AddEvent(ctx context.Context, visit, name, slug, size string, quantity int, at time.Time) error {
	path := "/products/" + slug
	props, err := json.Marshal(map[string]any{"slug": slug, "size": size, "quantity": quantity})
	if err != nil {
		return fmt.Errorf("event details: %w", err)
	}
	if err := t.q.InsertVisitEvent(ctx, dbq.InsertVisitEventParams{VisitID: uid(visit), Name: name, Path: &path, Props: props, OccurredAt: ts(at)}); err != nil {
		return fmt.Errorf("save %s event: %w", name, err)
	}
	if err := t.q.TouchVisit(ctx, dbq.TouchVisitParams{ID: uid(visit), LastAt: ts(at)}); err != nil {
		return fmt.Errorf("update visit: %w", err)
	}
	return nil
}

// PruneBags removes bags past their 30 days. Safe to run twice.
func PruneBags(ctx context.Context, q interface {
	RemoveExpiredBags(ctx context.Context) (int64, error)
}) (int64, error) {
	n, err := q.RemoveExpiredBags(ctx)
	if err != nil {
		return 0, fmt.Errorf("remove old bags: %w", err)
	}
	return n, nil
}

// FindCode is the active redeem code with this text (Phase 7); a wrong one counts towards the network's day.
func (s PGStore) FindCode(ctx context.Context, text string) (codes.Code, bool, error) {
	return codes.Lookup(ctx, dbq.New(s.Pool), text)
}

// PieceSizes is a product's sizes with their prices, by its page name, for the code's price on its page.
func (s PGStore) PieceSizes(ctx context.Context, slug string) ([]codes.Piece, error) {
	rows, err := dbq.New(s.Pool).PieceSizes(ctx, slug)
	if err != nil {
		return nil, fmt.Errorf("read the piece's sizes: %w", err)
	}
	out := make([]codes.Piece, 0, len(rows))
	for _, r := range rows {
		out = append(out, codes.Piece{ProductID: r.ProductID, VariantID: r.VariantID, UnitPaise: r.PricePaise, Quantity: 1})
	}
	return out, nil
}

// Offered is the codes the bag shows this shopper by itself (G2, 27 Dec 2026).
func (s PGStore) Offered(ctx context.Context, customer string) ([]codes.Code, error) {
	return codes.Offered(ctx, dbq.New(s.Pool), nuid(customer))
}

// UseRefused is checkout's check of a shopper's uses of a code, said already in the bag.
func (s PGStore) UseRefused(ctx context.Context, c codes.Code, customer string) (string, error) {
	return codes.UseRefused(ctx, dbq.New(s.Pool), c, codes.Use{Customer: nuid(customer), FirstOrder: true})
}
