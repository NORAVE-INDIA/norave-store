package checkout

// The delivery days a product page asks for: in general and for one pin code (19f3, 5a4, U2).

import (
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// deliveryAnswer is when a Ready to ship piece bought now reaches the shopper, as IST dates, and the working days
// behind them (to leave us, then with the courier) for the product data search engines read (U2).
type deliveryAnswer struct {
	ArriveFrom  string `json:"arrive_from"`
	ArriveBy    string `json:"arrive_by"`
	HandlingMin int    `json:"handling_min"`
	HandlingMax int    `json:"handling_max"`
	TransitMin  int    `json:"transit_min"`
	TransitMax  int    `json:"transit_max"`
}

func (h *Handler) delivery(w http.ResponseWriter, r *http.Request) {
	win, err := h.Service.Store.DeliveryWindow(r.Context())
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	from, by := win.Arrival(h.Service.now())
	// The dates move at most once a day, so a few minutes of keeping is safe.
	w.Header().Set("Cache-Control", "public, max-age=300")
	cMin, cMax := win.Courier()
	httpapi.JSON(w, http.StatusOK, deliveryAnswer{
		ArriveFrom: from.Format(time.DateOnly), ArriveBy: by.Format(time.DateOnly),
		HandlingMin: win.Min, HandlingMax: win.Max, TransitMin: cMin, TransitMax: cMax,
	})
}

// pinCode is a six digit pin code, never starting with 0.
var pinCode = regexp.MustCompile(`^[1-9][0-9]{5}$`)

// arrivalTo is the day a ready piece reaches one pin code, or that no courier reaches it.
type arrivalTo struct {
	Reaches  bool   `json:"reaches"`
	ArriveBy string `json:"arrive_by,omitempty"`
}

// deliveryTo answers the arrival day for a pin code: the last day the piece may leave plus the days of Shiprocket's
// pick of courier, counted like the window. 204 when the store cannot say (or the courier gave no days), so the page
// keeps the general window.
func (h *Handler) deliveryTo(w http.ResponseWriter, r *http.Request) {
	pin := chi.URLParam(r, "pin")
	if !pinCode.MatchString(pin) {
		httpapi.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Please enter the six digits of your pin code.", nil)
		return
	}
	if h.CourierDays == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	days, reaches, ok := h.CourierDays(r.Context(), pin)
	if !ok || (reaches && days < 1) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	if !reaches {
		httpapi.JSON(w, http.StatusOK, arrivalTo{})
		return
	}
	win, err := h.Service.Store.DeliveryWindow(r.Context())
	if err != nil {
		httpapi.Internal(w, r, err)
		return
	}
	httpapi.JSON(w, http.StatusOK, arrivalTo{Reaches: true, ArriveBy: workdaysAfter(h.Service.now(), win.Max+days).Format(time.DateOnly)})
}
