package catalog

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// Cutout is a product's see-through picture, whole and never cropped, for the season's window (W3).
type Cutout struct {
	Name  string `json:"name"`
	Image *Image `json:"image"`
	// ShiftX and ShiftY move the picture, in percent of its own size, so the piece in it is centred and stands on its
	// lowest point instead of the picture's empty edge. Zero for a picture whose margins were never read.
	ShiftX float64 `json:"shift_x"`
	ShiftY float64 `json:"shift_y"`
}

// standing reads the shift from where the piece sits in its picture, {left, top, right, bottom} in the picture's pixels.
func standing(width, height int, box []int32) (x, y float64) {
	if len(box) != 4 || width <= 0 || height <= 0 || box[0] < 0 || box[2] <= box[0] || int(box[2]) > width || box[3] <= box[1] || int(box[3]) > height {
		return 0, 0
	}
	percent := func(v float64) float64 { return math.Round(v*1000) / 10 }
	return percent(0.5 - float64(box[0]+box[2])/2/float64(width)), percent(1 - float64(box[3])/float64(height))
}

// Cutout is the see-through picture of the product with this slug, or nil when it has none or is not on the store.
func (s *Service) Cutout(ctx context.Context, slug string) (*Cutout, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	r, err := s.store.GetProductCutout(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read cutout: %w", err)
	}
	// The picture stands inside a link that already names the piece, so it needs no words of its own.
	img := buildLookImage(s.mediaBase, "", num(r.Width), num(r.Height), r.Variants)
	if img == nil {
		return nil, nil
	}
	x, y := standing(num(r.Width), num(r.Height), r.SubjectBox)
	return &Cutout{Name: str(r.Name), Image: img, ShiftX: x, ShiftY: y}, nil
}

// cutoutRoute answers {"cutout": null} for a piece without one, so the window falls back to the house hat.
func cutoutRoute(r chi.Router, svc *Service) {
	r.Get("/products/{slug}/cutout", func(w http.ResponseWriter, r *http.Request) {
		slug := chi.URLParam(r, "slug")
		if !ValidSlug(slug) {
			notFound(w, r)
			return
		}
		c, err := svc.Cutout(r.Context(), slug)
		if err != nil {
			httpapi.Internal(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", cacheControl)
		httpapi.JSON(w, http.StatusOK, map[string]any{"cutout": c})
	})
}
