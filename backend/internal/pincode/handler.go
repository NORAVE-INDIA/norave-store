package pincode

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// answer is what the address form fills in.
type answer struct {
	Pincode   string `json:"pincode"`
	City      string `json:"city"`
	StateCode string `json:"state_code"`
	// Every state India Post lists the pin code under, so the form warns only when the chosen state is none of them.
	StateCodes []string `json:"state_codes"`
}

// Routes adds GET /v1/pincodes/{pin} (mounted under /v1): the city and state of a pin code, or 404 when nobody knows it.
func Routes(r chi.Router, f *Finder) {
	r.Get("/pincodes/{pin}", func(w http.ResponseWriter, req *http.Request) {
		pin := chi.URLParam(req, "pin")
		p, ok := f.Find(req.Context(), pin)
		if !ok {
			httpapi.Error(w, req, http.StatusNotFound, "NOT_FOUND", "We do not know this pin code. Please type the city and choose the state.", nil)
			return
		}
		// A pin code's place never changes, so the browser may keep the answer for a day.
		w.Header().Set("Cache-Control", "public, max-age=86400")
		httpapi.JSON(w, http.StatusOK, answer{Pincode: pin, City: p.City, StateCode: p.State(), StateCodes: p.States})
	})
}
