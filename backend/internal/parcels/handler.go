package parcels

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
)

// HookRoutes registers the address Shiprocket posts every scan to, under /hooks/v1 beside Razorpay's. Shiprocket
// refuses an address with "shiprocket", "kartrocket", "sr" or "kr" in it, so it is called parcels.
func HookRoutes(r chi.Router, s *Service) {
	r.Post("/parcels", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		if !s.WebhookTokenOK(ctx, r.Header.Get("x-api-key")) {
			slog.WarnContext(ctx, "A parcel update was refused: the security token is wrong or not set")
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var body Webhook
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
			slog.WarnContext(ctx, "A parcel update could not be read", "error", err)
			w.WriteHeader(http.StatusOK) // Shiprocket wants 200 only; a body we cannot read is not worth a retry
			return
		}
		t, ok := body.Tracking()
		if ok {
			if _, err := s.Apply(ctx, t); err != nil {
				// The hourly check asks Shiprocket again, so nothing is lost by answering 200.
				slog.ErrorContext(ctx, "A parcel update could not be saved", "error", err)
			}
		}
		w.WriteHeader(http.StatusOK)
	})
}
