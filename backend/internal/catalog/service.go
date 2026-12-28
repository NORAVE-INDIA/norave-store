package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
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
	ListCatalogVariants(ctx context.Context, productIds []pgtype.UUID) ([]dbq.CatalogPublicVariantsV3, error)
	ListCatalogImages(ctx context.Context, productIds []pgtype.UUID) ([]dbq.ListCatalogImagesRow, error)
	ListLooks(ctx context.Context, side string) ([]dbq.CatalogPublicLooksV2, error)
	ListLooksWithProduct(ctx context.Context, productID pgtype.UUID) ([]dbq.CatalogPublicLooksV2, error)
	ListProductAudiences(ctx context.Context) ([]dbq.CatalogPublicProductAudienceV1, error)
	ListCatalogProductsByIDs(ctx context.Context, ids []pgtype.UUID) ([]dbq.ListCatalogProductsByIDsRow, error)
	ListCatalogProductIDsBySlugs(ctx context.Context, slugs []string) ([]pgtype.UUID, error)
	ListProductPairs(ctx context.Context, productID pgtype.UUID) ([]pgtype.UUID, error)
	GetTrendingRail(ctx context.Context, side string) (dbq.GetTrendingRailRow, error)
	ListClothingRail(ctx context.Context) ([]dbq.CatalogPublicClothingRailV1, error)
	ListTrendingIDs(ctx context.Context, side string) ([]pgtype.UUID, error)
	ListCollections(ctx context.Context) ([]dbq.ListCollectionsRow, error)
	GetCollectionBySlug(ctx context.Context, slug *string) (dbq.GetCollectionBySlugRow, error)
	ListCollectionProducts(ctx context.Context, collectionID pgtype.UUID) ([]dbq.ListCollectionProductsRow, error)
	CountCollectionProducts(ctx context.Context, hidden string) ([]dbq.CountCollectionProductsRow, error)
	GetProductLegal(ctx context.Context, id pgtype.UUID) (dbq.CatalogPublicProductLegalV1, error)
	ListCollectionsOfProduct(ctx context.Context, productID pgtype.UUID) ([]dbq.ListCollectionsOfProductRow, error)
	GetSearchNames(ctx context.Context) (string, error)
	ListCollectionMembers(ctx context.Context) ([]dbq.ListCollectionMembersRow, error)
	GetProductBatch(ctx context.Context, productID pgtype.UUID) (dbq.GetProductBatchRow, error)
	GetProductBatchBySlug(ctx context.Context, slug string) (dbq.GetProductBatchBySlugRow, error)
	GetProductCutout(ctx context.Context, slug string) (dbq.GetProductCutoutRow, error)
	ProductReviewSummary(ctx context.Context, productID pgtype.UUID) (dbq.ProductReviewSummaryRow, error)
	ProductReviews(ctx context.Context, arg dbq.ProductReviewsParams) ([]dbq.ProductReviewsRow, error)
	PublicReviewPhoto(ctx context.Context, arg dbq.PublicReviewPhotoParams) ([]byte, error)
	PublicReviewAuthorPhoto(ctx context.Context, reviewID pgtype.UUID) (dbq.PublicReviewAuthorPhotoRow, error)
}

// Service builds list and product payloads.
type Service struct {
	store     Store
	mediaBase string
	cache     *readcache.Cache // nil means every read goes to the database
	avatars   *http.Client     // fetches review writers' photos from Google
	reader    Reader           // reads long searches; nil reads them with the plain rules
	searchLog SearchLog        // writes down sent searches; nil writes none
	logCap    minuteCap        // the search log's writes this minute
}

// NewService returns a Service. mediaBase is MEDIA_PUBLIC_BASE_URL.
func NewService(store Store, mediaBase string) *Service {
	return &Service{store: store, mediaBase: mediaBase, avatars: avatarClient}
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
	c, err := s.getCached(ctx, slug)
	return c.product, err
}

// getCached is the product with its id, from the cache when it can.
func (s *Service) getCached(ctx context.Context, slug string) (cached, error) {
	return readcache.Load(ctx, s.cache, readcache.ProductKey(slug), func(c cached) []string {
		tags := append(readcache.ProductTags(slug, c.id), readcache.LooksTag, readcache.CollectionsTag)
		if len(c.product.Pairs) > 0 {
			// Wear it with shows other pieces' price and stock, and Mission Control sends "products" for every change
			// to a piece, so a picked piece's change clears this page too (U4).
			tags = append(tags, readcache.ProductListTag)
		}
		return tags
	},
		readcache.DefaultTTL, func(ctx context.Context) (cached, error) { return s.get(ctx, slug) })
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
		c := buildCard(str(r.Slug), str(r.Name), r.SellState, vs, images[r.ID])
		if r.UpdatedAt.Valid {
			at := r.UpdatedAt.Time.UTC()
			c.UpdatedAt = &at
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
	looks, err := s.lookbookOf(ctx, row.ID)
	if err != nil {
		return cached{}, err
	}
	legal, err := s.legalOf(ctx, row.ID)
	if err != nil {
		return cached{}, err
	}
	if sellState(row.SellState) == SellNotify && legal != nil && legal.MakerName == nil {
		legal = nil // coming soon with its facts not filled in: Mission Control's default country is not a fact about it
	}
	refs, err := s.collectionsOf(ctx, row.ID)
	if err != nil {
		return cached{}, err
	}
	batch, err := s.batchFor(ctx, row.ID)
	if err != nil {
		return cached{}, err
	}
	pairs, err := s.pairsOf(ctx, row.ID)
	if err != nil {
		return cached{}, err
	}
	price, mrp := startingPrice(vs)
	return cached{id: uuidString(row.ID), product: Product{
		Slug: str(row.Slug), Name: str(row.Name), Description: str(row.Description),
		SEOTitle: row.SeoTitle, SEODescription: row.SeoDescription,
		Images: imgs, Lookbook: looks, Pairs: pairs, Legal: legal, Collections: refs, Variants: vs, PricePaise: price, MRPPaise: mrp, OfferEndsAt: offerEnd(vs), Stock: productStock(vs),
		SellState: sellState(row.SellState), Batch: batch,
		Details: jsonList[Detail](row.Details), Questions: jsonList[Question](row.Questions),
		FitNote: row.FitNote, SizeChart: sizeChartOf(row.ChartKind, row.ChartColumns, row.ChartRows, row.ChartNote),
		MadeFor: row.MadeFor,
	}}, nil
}

// sizeChartOf is the product's size chart, or nil when it has none (no kind) or what was published cannot be read.
func sizeChartOf(kind string, columns, rows []byte, note string) *SizeChart {
	cols, list := jsonList[string](columns), jsonList[[]string](rows)
	if kind == "" || len(cols) == 0 {
		return nil
	}
	if list == nil {
		list = [][]string{}
	}
	return &SizeChart{Kind: kind, Columns: cols, Rows: list, Note: note}
}

// buildCard is one product in a list: the starting price over all its variants and its first two pictures.
func buildCard(slug, name, state string, vs []Variant, imgs []Image) Card {
	price, mrp := startingPrice(vs)
	c := Card{Slug: slug, Name: name, PricePaise: price, MRPPaise: mrp, OfferEndsAt: offerEnd(vs), Stock: productStock(vs), SellState: sellState(state)}
	if len(imgs) > 0 {
		c.Image = &imgs[0]
		if len(imgs) > 1 {
			c.HoverImage = &imgs[1]
		}
	}
	return c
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
		if r.OfferEndsAt.Valid && v.MRPPaise != nil {
			end := r.OfferEndsAt.Time
			v.OfferEndsAt = &end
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

// jsonList reads a list Mission Control published. A broken value reads as empty rather than failing the page.
func jsonList[T any](raw []byte) []T {
	out := []T{}
	if err := json.Unmarshal(raw, &out); err != nil || out == nil {
		return []T{}
	}
	return out
}
