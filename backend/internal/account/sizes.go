package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Your sizes (Phase 4, step 4b; account plan item 9): one size per kind of size chart, saved once. The product page
// marks the size whose label is the same and never picks it by itself. The sizes offered for a kind are the first
// column of the live size charts of that kind, in chart order, so a shopper only picks a size the store sells.

// SizeKinds are the kinds a shopper keeps a size for, the kinds of size chart less "other".
var SizeKinds = []string{"hats", "caps", "boots", "belts", "full_sleeve", "half_sleeve", "vests", "lowers"}

// ErrUnknownSize is a size no live chart of that kind offers.
var ErrUnknownSize = errors.New("no chart of that kind has that size")

// Sizes is what the Your sizes card shows: the shopper's sizes by kind, and the sizes each kind offers.
type Sizes struct {
	Mine    map[string]string   `json:"mine"`
	Choices map[string][]string `json:"choices"`
}

// Sizes answers the signed in shopper's sizes and the choices.
func (s *Service) Sizes(ctx context.Context, token string) (Sizes, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return Sizes{}, err
	}
	mine, err := s.Store.ShopperSizes(ctx, ses.CustomerID)
	if err != nil {
		return Sizes{}, err
	}
	choices, err := s.Store.SizeChoices(ctx)
	if err != nil {
		return Sizes{}, err
	}
	return Sizes{Mine: mine, Choices: choices}, nil
}

// SaveSize keeps the shopper's size for one kind, or forgets it when size is empty. Only a size a live chart of that
// kind offers is kept. Answers the sizes as they are now.
func (s *Service) SaveSize(ctx context.Context, token, kind, size string) (Sizes, error) {
	size = strings.TrimSpace(size)
	if !knownKind(kind) || len(size) > 40 {
		return Sizes{}, ErrBadRequest
	}
	ses, err := s.session(ctx, token)
	if err != nil {
		return Sizes{}, err
	}
	choices, err := s.Store.SizeChoices(ctx)
	if err != nil {
		return Sizes{}, err
	}
	if size == "" {
		err = s.Store.ForgetSize(ctx, ses.CustomerID, kind)
	} else if !contains(choices[kind], size) {
		return Sizes{}, ErrUnknownSize
	} else {
		err = s.Store.SaveSize(ctx, ses.CustomerID, kind, size)
	}
	if err != nil {
		return Sizes{}, err
	}
	mine, err := s.Store.ShopperSizes(ctx, ses.CustomerID)
	if err != nil {
		return Sizes{}, err
	}
	return Sizes{Mine: mine, Choices: choices}, nil
}

func knownKind(k string) bool { return contains(SizeKinds, k) }

func contains(list []string, v string) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

// sizeChoices turns the live charts into the sizes each kind offers: the first column, in chart order, each once.
func sizeChoices(rows []dbq.SizeChartKindsRow) map[string][]string {
	out := map[string][]string{}
	for _, r := range rows {
		var table [][]string
		if json.Unmarshal(r.ChartRows, &table) != nil || !knownKind(r.Kind) {
			continue
		}
		for _, row := range table {
			if len(row) == 0 {
				continue
			}
			if size := strings.TrimSpace(row[0]); size != "" && !contains(out[r.Kind], size) {
				out[r.Kind] = append(out[r.Kind], size)
			}
		}
	}
	return out
}

// ShopperSizes reads the person's sizes by kind.
func (s PGStore) ShopperSizes(ctx context.Context, customerID string) (map[string]string, error) {
	rows, err := s.q().ShopperSizes(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read sizes: %w", err)
	}
	out := make(map[string]string, len(rows))
	for _, r := range rows {
		out[r.Kind] = r.Size
	}
	return out, nil
}

// SaveSize keeps one size.
func (s PGStore) SaveSize(ctx context.Context, customerID, kind, size string) error {
	if err := s.q().SaveShopperSize(ctx, dbq.SaveShopperSizeParams{CustomerID: uid(customerID), Kind: kind, Size: size}); err != nil {
		return fmt.Errorf("save size: %w", err)
	}
	return nil
}

// ForgetSize removes one size.
func (s PGStore) ForgetSize(ctx context.Context, customerID, kind string) error {
	if err := s.q().ForgetShopperSize(ctx, dbq.ForgetShopperSizeParams{CustomerID: uid(customerID), Kind: kind}); err != nil {
		return fmt.Errorf("forget size: %w", err)
	}
	return nil
}

// SizeChoices reads the sizes each kind offers, from the live size charts.
func (s PGStore) SizeChoices(ctx context.Context) (map[string][]string, error) {
	rows, err := s.q().SizeChartKinds(ctx)
	if err != nil {
		return nil, fmt.Errorf("read size charts: %w", err)
	}
	return sizeChoices(rows), nil
}
