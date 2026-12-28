// Package catalog serves the product list and product pages from what Mission
// Control published (the catalog_public views). Nothing here is hardcoded:
// names, prices, pictures and stock all come from those views.
package catalog

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Selling states Mission Control sets on a product. A product with no state yet is Notify me.
const (
	SellNotify   = "notify"
	SellPreorder = "preorder"
	SellReady    = "ready"
)

// sellState keeps a published state to the three known ones; anything else is Notify me.
func sellState(s string) string {
	if s == SellPreorder || s == SellReady {
		return s
	}
	return SellNotify
}

// Stock states shoppers see. Exact counts are never exposed.
const (
	InStock  = "in_stock"
	Low      = "low"
	SoldOut  = "sold_out"
	maxSlug  = 120
	ratioOrg = "orig"
	ratio4x5 = "4x5"
)

// Source is one picture size as published by Mission Control.
type Source struct {
	Width int    `json:"width"`
	Src   string `json:"src"`
}

// Image is one product picture with its sizes, smallest first.
type Image struct {
	Alt     string   `json:"alt"`
	Width   int      `json:"width"`
	Height  int      `json:"height"`
	Sources []Source `json:"sources"`
}

// Card is one product in the list.
type Card struct {
	Slug       string `json:"slug"`
	Name       string `json:"name"`
	PricePaise int64  `json:"price_paise"`
	MRPPaise   *int64 `json:"mrp_paise"`
	Image      *Image `json:"image"`
	HoverImage *Image `json:"hover_image"`
	Stock      string `json:"stock"`
	// SellState is notify (Notify me, not open yet), preorder or ready (ready to ship).
	SellState string `json:"sell_state"`
	// OfferEndsAt is when the sale on the price shown ends, null when no dated sale runs (store issue #2).
	OfferEndsAt *time.Time `json:"offer_ends_at"`
	// MadeFor is men, women or everyone, in the lists that know the store's two sides (shop, collections, search).
	MadeFor string `json:"made_for,omitempty"`
	// UpdatedAt is when the product last changed, for the sitemap; only the product list sends it.
	UpdatedAt *time.Time `json:"updated_at,omitempty"`
}

// Variant is one size and colour of a product.
type Variant struct {
	ID         string  `json:"id"`
	SKU        string  `json:"sku"`
	Size       string  `json:"size"`
	Colour     *string `json:"colour"`
	PricePaise int64   `json:"price_paise"`
	MRPPaise   *int64  `json:"mrp_paise"`
	Stock      string  `json:"stock"`
	// Left is the remaining count, shown only when stock is low.
	Left *int `json:"left"`
	// OfferEndsAt is when this size's sale ends, null when no dated sale runs on it.
	OfferEndsAt *time.Time `json:"offer_ends_at"`
}

// Piece is a product tagged in a look, with its price and where its pin sits on the photo: X across (0 left, 1 right)
// and Y down (0 top, 1 bottom).
type Piece struct {
	Slug       string  `json:"slug"`
	Name       string  `json:"name"`
	PricePaise int64   `json:"price_paise"`
	MRPPaise   *int64  `json:"mrp_paise"`
	Image      *Image  `json:"image"`
	X          float64 `json:"x"`
	Y          float64 `json:"y"`
}

// Look is one look of the lookbook: a photo and the pieces tagged on it.
type Look struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	// Side is whose Lookbook it is in: men, women or both. Kind is cut_out for a model on his runway, scene for a whole
	// photo in hers.
	Side string `json:"side"`
	Kind string `json:"kind"`
	// Line is the few words under a scene's title.
	Line  string `json:"line"`
	Image Image  `json:"image"`
	// Focus is the point of the photo that stays in frame, a CSS object-position.
	Focus  string  `json:"focus"`
	Pieces []Piece `json:"pieces"`
	// Shots are the closer photos beside a scene. Never null.
	Shots []Shot `json:"shots"`
}

// Shot is a closer photo beside a scene, with the piece it shows, or none.
type Shot struct {
	Image Image  `json:"image"`
	Focus string `json:"focus"`
	Piece *Piece `json:"piece"`
}

// LooksResponse is the payload of GET /v1/looks.
type LooksResponse struct {
	Looks []Look `json:"looks"`
}

// Product is the full product page payload.
type Product struct {
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	Description string `json:"description"`
	// SEOTitle and SEODescription are what the owner wrote for search results in Mission Control; empty means
	// the page uses the product name and a plain text cut of the description.
	SEOTitle       string  `json:"seo_title"`
	SEODescription string  `json:"seo_description"`
	Images         []Image `json:"images"`
	// Lookbook holds the visible looks this product is tagged in, in runway order. It is empty when there are none.
	Lookbook []Look `json:"lookbook"`
	// Pairs are the pieces the team picked to wear with this one (U4), in their order; empty when none.
	Pairs []Card `json:"pairs"`
	// Legal holds the facts the Legal Metrology rules ask a listing to show; null when none are filled in.
	Legal *Legal `json:"legal"`
	// Collections are the live collections that hold this product, in the owner's order. Never null.
	Collections []CollectionRef `json:"collections"`
	Variants    []Variant       `json:"variants"`
	PricePaise  int64           `json:"price_paise"`
	MRPPaise    *int64          `json:"mrp_paise"`
	// OfferEndsAt is when the sale on the starting price ends, null when no dated sale runs.
	OfferEndsAt *time.Time `json:"offer_ends_at"`
	Stock       string     `json:"stock"`
	// SellState is notify (Notify me, not open yet), preorder or ready (ready to ship).
	SellState string `json:"sell_state"`
	// Batch is the latest batch that has opened (S8c), or null. The live count comes from GET .../batch.
	Batch *Batch `json:"batch"`
	// Details and Questions are the facts and the questions with answers written in Mission Control (Phase 2).
	// Never null.
	Details   []Detail   `json:"details"`
	Questions []Question `json:"questions"`
	// FitNote is a line on how it fits, and SizeChart the chart shoppers open from the size picker (Phase 4). The
	// note is empty and the chart null when Mission Control has none for this product.
	FitNote   string     `json:"fit_note"`
	SizeChart *SizeChart `json:"size_chart"`
	// MadeFor is who the piece is for (R4): men, women or everyone, for search engines. Empty when not known.
	MadeFor string `json:"made_for"`
}

// SizeChart is a size table: its kind (hats, boots, belts or other), column names, rows and how to measure.
type SizeChart struct {
	Kind    string     `json:"kind"`
	Columns []string   `json:"columns"`
	Rows    [][]string `json:"rows"`
	Note    string     `json:"note"`
}

// Detail is one fact line of a product (Material: Full grain leather).
type Detail struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

// Question is a question shoppers ask, with its answer.
type Question struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

// ListResponse is the payload of GET /v1/products.
type ListResponse struct {
	Products   []Card `json:"products"`
	NextCursor string `json:"next_cursor"`
}

// ProductResponse is the payload of GET /v1/products/{slug}.
type ProductResponse struct {
	Product Product `json:"product"`
}

var slugRe = regexp.MustCompile(`^[a-z0-9-]+$`)

// ValidSlug reports whether s is a legal product slug.
func ValidSlug(s string) bool { return s != "" && len(s) <= maxSlug && slugRe.MatchString(s) }

// variantStock is the state of one variant.
func variantStock(available, threshold int) string {
	switch {
	case available <= 0:
		return SoldOut
	case available <= threshold:
		return Low
	}
	return InStock
}

// productStock rolls variant states up: sold out only when all are, low when any is.
func productStock(variants []Variant) string {
	soldOut, low := 0, false
	for _, v := range variants {
		switch v.Stock {
		case SoldOut:
			soldOut++
		case Low:
			low = true
		}
	}
	switch {
	case len(variants) == 0 || soldOut == len(variants):
		return SoldOut
	case low:
		return Low
	}
	return InStock
}

// startingPrice is the lowest variant price, and its crossed out price only
// when that is higher than the price. Variants must not be empty.
func startingPrice(variants []Variant) (price int64, mrp *int64) {
	price = variants[0].PricePaise
	for _, v := range variants {
		if v.PricePaise < price {
			price = v.PricePaise
		}
	}
	for _, v := range variants {
		if v.PricePaise == price && v.MRPPaise != nil && *v.MRPPaise > price && (mrp == nil || *v.MRPPaise > *mrp) {
			m := *v.MRPPaise
			mrp = &m
		}
	}
	return price, mrp
}

// offerEnd is when the sale on the starting price ends: the earliest end among the sizes at that price, so the
// line never promises the offer longer than any of them keeps it. Nil when a size at that price is not on a dated
// sale, as that price then stays after the end and the line would be a false deadline.
func offerEnd(variants []Variant) *time.Time {
	if len(variants) == 0 {
		return nil
	}
	price, _ := startingPrice(variants)
	var end *time.Time
	for _, v := range variants {
		if v.PricePaise != price {
			continue
		}
		if v.OfferEndsAt == nil {
			return nil
		}
		if end == nil || v.OfferEndsAt.Before(*end) {
			end = v.OfferEndsAt
		}
	}
	return end
}

// publishedSize mirrors one entry of the product_images_v1.variants list.
type publishedSize struct {
	Ratio  string `json:"ratio"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Key    string `json:"key"`
}

// buildImage turns a published picture into an Image. It uses the 4x5 sizes,
// or the original when there are none. It returns nil when nothing is usable.
func buildImage(mediaBase, alt string, width, height int, sizesJSON []byte) *Image {
	return buildImageOf(mediaBase, alt, width, height, sizesJSON, ratio4x5)
}

// CardImage is a product's card picture for other parts of the store (the bag), built like the catalog's own.
func CardImage(mediaBase, alt string, width, height int, sizesJSON []byte) *Image {
	return buildImage(mediaBase, alt, width, height, sizesJSON)
}

// buildLookImage is buildImage for a look: the original shape first, since a cut-out is never cropped.
func buildLookImage(mediaBase, alt string, width, height int, sizesJSON []byte) *Image {
	return buildImageOf(mediaBase, alt, width, height, sizesJSON, ratioOrg)
}

func buildImageOf(mediaBase, alt string, width, height int, sizesJSON []byte, preferred string) *Image {
	if strings.TrimSpace(mediaBase) == "" {
		return nil // no public base, so any URL would be relative and unusable
	}
	var sizes []publishedSize
	if err := json.Unmarshal(sizesJSON, &sizes); err != nil {
		return nil
	}
	pick := func(ratio string) []Source {
		var out []Source
		for _, s := range sizes {
			if s.Ratio == ratio && s.Key != "" && s.Width > 0 {
				out = append(out, Source{Width: s.Width, Src: strings.TrimRight(mediaBase, "/") + "/" + strings.TrimLeft(s.Key, "/")})
			}
		}
		return out
	}
	src := pick(preferred)
	if len(src) == 0 {
		src = pick(ratioOrg)
	}
	if len(src) == 0 {
		src = pick(ratio4x5)
	}
	if len(src) == 0 {
		return nil
	}
	sort.Slice(src, func(i, j int) bool { return src[i].Width < src[j].Width })
	// Width and height describe the largest source in the same ratio.
	for _, s := range sizes {
		if s.Width == src[len(src)-1].Width && s.Height > 0 && (s.Ratio == ratio4x5 || s.Ratio == ratioOrg) {
			width, height = s.Width, s.Height
			break
		}
	}
	return &Image{Alt: alt, Width: width, Height: height, Sources: src}
}

// errBadCursor means the cursor text was not made by this API.
var errBadCursor = errors.New("bad cursor")

type cursorBody struct {
	Name string `json:"n"`
	ID   string `json:"i"`
}

func encodeCursor(name, id string) string {
	b, _ := json.Marshal(cursorBody{Name: name, ID: id})
	return base64.RawURLEncoding.EncodeToString(b)
}

func decodeCursor(s string) (name, id string, err error) {
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return "", "", errBadCursor
	}
	var c cursorBody
	if err := json.Unmarshal(raw, &c); err != nil || c.Name == "" || c.ID == "" {
		return "", "", errBadCursor
	}
	return c.Name, c.ID, nil
}
