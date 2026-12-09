package account

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Codes kept for one shopper (Phase 7, 9 Dec 2026): Mission Control may keep a redeem code for one shopper alone, and
// Your codes lists those still on, not ended and not used up, so the shopper finds the code that was made for them. Checkout takes
// it only from their account (checkout.codeUses).

// KeptCode is a code kept for the shopper. Percent is whole percent for a percent code; OffPaise the amount for a flat one.
type KeptCode struct {
	Code          string     `json:"code"`
	Percent       int        `json:"percent,omitempty"`
	OffPaise      int64      `json:"off_paise,omitempty"`
	MinOrderPaise int64      `json:"min_order_paise"`
	StartsAt      *time.Time `json:"starts_at"` // only while the code has not started
	EndsAt        *time.Time `json:"ends_at"`
	// Each is a code's own saving on each product, by name; empty for a code with one saving.
	Each []KeptSaving `json:"each,omitempty"`
}

// KeptSaving is one product's own saving: whole percent, or an amount off each piece.
type KeptSaving struct {
	Name     string `json:"name"`
	Percent  int    `json:"percent,omitempty"`
	OffPaise int64  `json:"off_paise,omitempty"`
}

// KeptCodes answers the codes kept for the signed in shopper.
func (s *Service) KeptCodes(ctx context.Context, token string) ([]KeptCode, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return nil, err
	}
	rows, err := s.Store.KeptCodes(ctx, ses.CustomerID)
	if err != nil {
		return nil, err
	}
	out := make([]KeptCode, 0, len(rows))
	for _, r := range rows {
		k := KeptCode{Code: r.Code, MinOrderPaise: r.MinOrderPaise}
		if r.Kind == "percent" {
			k.Percent = int(r.Value / 100) // basis points
		} else {
			k.OffPaise = int64(r.Value)
		}
		var each []struct {
			Name  string `json:"name"`
			Kind  string `json:"kind"`
			Value int64  `json:"value"`
		}
		if err := json.Unmarshal(r.Each, &each); len(r.Each) > 0 && err != nil {
			return nil, fmt.Errorf("read a kept code's savings: %w", err)
		}
		for _, e := range each {
			ks := KeptSaving{Name: e.Name}
			if e.Kind == "percent" {
				ks.Percent = int(e.Value / 100)
			} else {
				ks.OffPaise = e.Value
			}
			k.Each = append(k.Each, ks)
		}
		if r.StartsAt.Valid && r.StartsAt.Time.After(time.Now()) {
			t := r.StartsAt.Time.UTC()
			k.StartsAt = &t
		}
		if r.EndsAt.Valid {
			t := r.EndsAt.Time.UTC()
			k.EndsAt = &t
		}
		out = append(out, k)
	}
	return out, nil
}

// KeptCodes implements Store.
func (s PGStore) KeptCodes(ctx context.Context, customerID string) ([]dbq.CodesKeptForRow, error) {
	rows, err := s.q().CodesKeptFor(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read codes kept for the shopper: %w", err)
	}
	return rows, nil
}
