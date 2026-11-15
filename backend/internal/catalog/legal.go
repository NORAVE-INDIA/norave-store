package catalog

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Legal is what a product page must show under the Legal Metrology rules. A field is null when it is empty.
type Legal struct {
	CountryOfOrigin  *string `json:"country_of_origin"`
	MakerKind        *string `json:"maker_kind"`
	MakerName        *string `json:"maker_name"`
	MakerAddress     *string `json:"maker_address"`
	NetQuantityCount *int    `json:"net_quantity_count"`
	NetQuantityUnit  *string `json:"net_quantity_unit"`
	MadeOn           *string `json:"made_on"` // YYYY-MM
	MadeKind         *string `json:"made_kind"`
	CareName         *string `json:"care_name"`
	CarePhone        *string `json:"care_phone"`
	CareEmail        *string `json:"care_email"`
}

// CollectionRef is a collection as another page links to it.
type CollectionRef struct {
	Slug string `json:"slug"`
	Name string `json:"name"`
}

// text is nil for an empty or blank value, never "".
func text(p *string) *string {
	if p == nil {
		return nil
	}
	t := strings.TrimSpace(*p)
	if t == "" {
		return nil
	}
	return &t
}

// buildLegal maps the view row. It returns nil when nothing at all is filled in.
func buildLegal(r dbq.CatalogPublicProductLegalV1) *Legal {
	l := Legal{
		CountryOfOrigin: text(r.CountryOfOrigin), MakerKind: text(r.MakerKind), MakerName: text(r.MakerName),
		MakerAddress: text(r.MakerAddress), NetQuantityUnit: text(r.NetQuantityUnit), MadeKind: text(r.MadeKind),
		CareName: text(r.CareName), CarePhone: text(r.CarePhone), CareEmail: text(r.CareEmail),
	}
	if r.NetQuantityCount != nil && *r.NetQuantityCount > 0 {
		n := int(*r.NetQuantityCount)
		l.NetQuantityCount = &n
	}
	if r.MadeOn.Valid {
		m := r.MadeOn.Time.Format("2006-01")
		l.MadeOn = &m
	}
	if (Legal{}) == l {
		return nil
	}
	return &l
}

func (s *Service) legalOf(ctx context.Context, id pgtype.UUID) (*Legal, error) {
	row, err := s.store.GetProductLegal(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get product legal: %w", err)
	}
	return buildLegal(row), nil
}

// collectionsOf is the live collections holding a product. Always a list, never null.
func (s *Service) collectionsOf(ctx context.Context, id pgtype.UUID) ([]CollectionRef, error) {
	rows, err := s.store.ListCollectionsOfProduct(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("list collections of product: %w", err)
	}
	out := make([]CollectionRef, 0, len(rows))
	for _, r := range rows {
		out = append(out, CollectionRef{Slug: str(r.Slug), Name: str(r.Name)})
	}
	return out, nil
}
