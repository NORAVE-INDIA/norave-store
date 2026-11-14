package catalog

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
)

// ErrNotFound means no live product has that slug.
var ErrNotFound = errors.New("product not found")

// queryTimeout bounds every group of database reads for one request.
const queryTimeout = 5 * time.Second

// Store is what the service reads. *dbq.Queries satisfies it.
type Store interface {
	ListCatalogProducts(ctx context.Context, arg dbq.ListCatalogProductsParams) ([]dbq.ListCatalogProductsRow, error)
	GetCatalogProductBySlug(ctx context.Context, slug *string) (dbq.GetCatalogProductBySlugRow, error)
	ListCatalogVariants(ctx context.Context, productIds []pgtype.UUID) ([]dbq.CatalogPublicVariantsV2, error)
	ListCatalogImages(ctx context.Context, productIds []pgtype.UUID) ([]dbq.ListCatalogImagesRow, error)
	ListCatalogLooks(ctx context.Context, productIds []pgtype.UUID) ([]dbq.ListCatalogLooksRow, error)
	ListCatalogProductsByIDs(ctx context.Context, ids []pgtype.UUID) ([]dbq.ListCatalogProductsByIDsRow, error)
	GetTrendingRail(ctx context.Context) (dbq.ContentPublicTrendingRailV2, error)
	ListClothingRail(ctx context.Context) ([]dbq.CatalogPublicClothingRailV1, error)
	ListTrendingIDs(ctx context.Context) ([]pgtype.UUID, error)
}

// Service builds list and product payloads.
type Service struct {
	store     Store
	mediaBase string
	cache     *readcache.Cache // nil means every read goes to the database
}

// NewService returns a Service. mediaBase is MEDIA_PUBLIC_BASE_URL.
func NewService(store Store, mediaBase string) *Service {
	return &Service{store: store, mediaBase: mediaBase}
}

// WithCache keeps reads in c until Mission Control says they changed (or 30 seconds pass).
func (s *Service) WithCache(c *readcache.Cache) *Service {
	s.cache = c
	return s
}

// List returns one page of cards after the cursor ("" for the first page), from the cache when it can.
func (s *Service) List(ctx context.Context, limit int, cursor string) (ListResponse, error) {
	return readcache.Load(ctx, s.cache, readcache.ProductListKey(limit, cursor), readcache.Fixed[ListResponse](readcache.ProductListTag),
		readcache.DefaultTTL, func(ctx context.Context) (ListResponse, error) { return s.list(ctx, limit, cursor) })
}

// cached is a product with its id, which the change notices name it by.
type cached struct {
	product Product
	id      string
}

// Get returns the full product for a slug, or ErrNotFound, from the cache when it can.
func (s *Service) Get(ctx context.Context, slug string) (Product, error) {
	c, err := readcache.Load(ctx, s.cache, readcache.ProductKey(slug), func(c cached) []string { return readcache.ProductTags(slug, c.id) },
		readcache.DefaultTTL, func(ctx context.Context) (cached, error) { return s.get(ctx, slug) })
	return c.product, err
}

func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func num(p *int32) int {
	if p == nil {
		return 0
	}
	return int(*p)
}

func (s *Service) list(ctx context.Context, limit int, cursor string) (ListResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	params := dbq.ListCatalogProductsParams{PageSize: int32(limit + 1)} //nolint:gosec // limit is 1..48
	if cursor != "" {
		name, id, err := decodeCursor(cursor)
		if err != nil {
			return ListResponse{}, err
		}
		params.AfterName = name
		if err := params.AfterID.Scan(id); err != nil {
			return ListResponse{}, errBadCursor
		}
	}
	rows, err := s.store.ListCatalogProducts(ctx, params)
	if err != nil {
		return ListResponse{}, fmt.Errorf("list products: %w", err)
	}
	next := ""
	if len(rows) > limit {
		rows = rows[:limit]
		last := rows[len(rows)-1]
		next = encodeCursor(str(last.Name), uuidString(last.ID))
	}
	ids := make([]pgtype.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	variants, images, err := s.load(ctx, ids)
	if err != nil {
		return ListResponse{}, err
	}
	out := ListResponse{Products: make([]Card, 0, len(rows)), NextCursor: next}
	for _, r := range rows {
		vs := variants[r.ID]
		if len(vs) == 0 {
			continue
		}
		price, mrp := startingPrice(vs)
		c := Card{Slug: str(r.Slug), Name: str(r.Name), PricePaise: price, MRPPaise: mrp, Stock: productStock(vs)}
		if imgs := images[r.ID]; len(imgs) > 0 {
			c.Image = &imgs[0]
			if len(imgs) > 1 {
				c.HoverImage = &imgs[1]
			}
		}
		out.Products = append(out.Products, c)
	}
	return out, nil
}

func (s *Service) get(ctx context.Context, slug string) (cached, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	row, err := s.store.GetCatalogProductBySlug(ctx, &slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return cached{}, ErrNotFound
	}
	if err != nil {
		return cached{}, fmt.Errorf("get product: %w", err)
	}
	variants, images, err := s.load(ctx, []pgtype.UUID{row.ID})
	if err != nil {
		return cached{}, err
	}
	vs := variants[row.ID]
	if len(vs) == 0 {
		return cached{}, ErrNotFound
	}
	imgs := images[row.ID]
	if imgs == nil {
		imgs = []Image{}
	}
	looks, err := s.lookbook(ctx, row.ID)
	if err != nil {
		return cached{}, err
	}
	price, mrp := startingPrice(vs)
	return cached{id: uuidString(row.ID), product: Product{
		Slug: str(row.Slug), Name: str(row.Name), Description: str(row.Description),
		SEOTitle: row.SeoTitle, SEODescription: row.SeoDescription,
		Images: imgs, Lookbook: looks, Variants: vs, PricePaise: price, MRPPaise: mrp, Stock: productStock(vs),
	}}, nil
}

// lookbook reads the looks of a product and the pieces worn in each, with their price and first photo.
// It is an empty list when the lookbook is off or no look has a usable picture.
func (s *Service) lookbook(ctx context.Context, id pgtype.UUID) ([]Look, error) {
	rows, err := s.store.ListCatalogLooks(ctx, []pgtype.UUID{id})
	if err != nil {
		return nil, fmt.Errorf("list looks: %w", err)
	}
	out := []Look{}
	if len(rows) == 0 {
		return out, nil
	}
	var pieceIDs []pgtype.UUID
	for _, r := range rows {
		for _, p := range r.PieceProductIds {
			if !containsUUID(pieceIDs, p) {
				pieceIDs = append(pieceIDs, p)
			}
		}
	}
	pieces := map[pgtype.UUID]Piece{}
	if len(pieceIDs) > 0 {
		named, err := s.store.ListCatalogProductsByIDs(ctx, pieceIDs)
		if err != nil {
			return nil, fmt.Errorf("list pieces: %w", err)
		}
		variants, images, err := s.load(ctx, pieceIDs)
		if err != nil {
			return nil, err
		}
		for _, n := range named {
			vs := variants[n.ID]
			if len(vs) == 0 {
				continue
			}
			price, mrp := startingPrice(vs)
			p := Piece{Slug: str(n.Slug), Name: str(n.Name), PricePaise: price, MRPPaise: mrp}
			if imgs := images[n.ID]; len(imgs) > 0 {
				p.Image = &imgs[0]
			}
			pieces[n.ID] = p
		}
	}
	for _, r := range rows {
		img := buildLookImage(s.mediaBase, str(r.AltText), num(r.Width), num(r.Height), r.Variants)
		if img == nil {
			continue
		}
		look := Look{Image: *img, Pieces: []Piece{}}
		for _, pid := range r.PieceProductIds {
			if p, ok := pieces[pid]; ok {
				look.Pieces = append(look.Pieces, p)
			}
		}
		out = append(out, look)
	}
	return out, nil
}

func containsUUID(list []pgtype.UUID, id pgtype.UUID) bool {
	for _, x := range list {
		if x == id {
			return true
		}
	}
	return false
}

// load reads variants and images for the products, grouped by product id.
func (s *Service) load(ctx context.Context, ids []pgtype.UUID) (map[pgtype.UUID][]Variant, map[pgtype.UUID][]Image, error) {
	vrows, err := s.store.ListCatalogVariants(ctx, ids)
	if err != nil {
		return nil, nil, fmt.Errorf("list variants: %w", err)
	}
	irows, err := s.store.ListCatalogImages(ctx, ids)
	if err != nil {
		return nil, nil, fmt.Errorf("list images: %w", err)
	}
	variants := make(map[pgtype.UUID][]Variant)
	for _, r := range vrows {
		threshold := num(r.LowStockThreshold)
		avail := num(r.Available)
		v := Variant{
			ID: uuidString(r.ID), SKU: str(r.Sku), Size: str(r.Size), Colour: r.Colour,
			PricePaise: derefInt64(r.PricePaise), Stock: variantStock(avail, threshold),
		}
		if r.MrpPaise != nil && *r.MrpPaise > v.PricePaise {
			m := *r.MrpPaise
			v.MRPPaise = &m
		}
		if v.Stock == Low {
			left := avail
			v.Left = &left
		}
		variants[r.ProductID] = append(variants[r.ProductID], v)
	}
	images := make(map[pgtype.UUID][]Image)
	for _, r := range irows {
		if img := buildImage(s.mediaBase, str(r.AltText), num(r.Width), num(r.Height), r.Variants); img != nil {
			images[r.ProductID] = append(images[r.ProductID], *img)
		}
	}
	return variants, images, nil
}

func derefInt64(p *int64) int64 {
	if p == nil {
		return 0
	}
	return *p
}

func uuidString(u pgtype.UUID) string {
	v, err := u.Value()
	if err != nil || v == nil {
		return ""
	}
	return v.(string)
}
