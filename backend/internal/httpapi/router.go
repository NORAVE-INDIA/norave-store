package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

// Pinger is what the readiness check needs from the database pool.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Deps is everything the router needs. A nil DB means no DATABASE_URL is set.
type Deps struct {
	Env             string
	Version         string
	CORSOrigins     []string
	RateLimitPerMin int
	RequestTimeout  time.Duration
	DB              Pinger
	Started         time.Time
	// OriginSecret switches on the origin lock (see originLock). Empty in development.
	OriginSecret string
	// Mount adds the domain routes under /v1.
	Mount func(r chi.Router)
	// MountHooks adds outside services' signed webhooks under /hooks/v1 (Razorpay). Like the internal routes they
	// skip the origin lock and get their own rate limit: each handler checks its own signature.
	MountHooks func(r chi.Router)
	// MountInternal adds the signed Mission Control routes under /internal/v1.
	// They sit outside the shopper rules and get their own, smaller rate limit.
	MountInternal func(r chi.Router)
}

// internalRatePerMin is the per IP limit on /internal/v1, separate from the shopper one.
const internalRatePerMin = 60

// internalPrefix is where Mission Control's signed calls arrive. They skip the origin lock (see originLock).
const internalPrefix = "/internal/v1/"

// hooksPrefix is where outside services' signed webhooks arrive. They skip the origin lock too.
const hooksPrefix = "/hooks/v1/"

// hooksRatePerMin is the per IP limit on /hooks/v1.
const hooksRatePerMin = 300

// NewRouter builds the chain in the order from CLAUDE.md: request ID, logger
// and recover (one middleware), origin lock, security headers, CORS, body
// limit, timeout, rate limit. Health checks sit before the rate limit so the
// keep warm ping is never refused.
func NewRouter(d Deps) http.Handler {
	logging.PanicBody = func(w http.ResponseWriter, requestID string) {
		JSON(w, http.StatusInternalServerError, ErrorBody{Error: ErrorDetail{
			Code: "INTERNAL", Message: "Something went wrong on our side. Please try again.", RequestID: requestID,
		}})
	}
	r := chi.NewRouter()
	r.Use(logging.Middleware)
	r.Use(originLock(d.OriginSecret))
	r.Use(securityHeaders(d.Env != "development"))
	r.Use(corsHandler(d.CORSOrigins))
	r.Use(bodyLimit)
	r.Use(middleware.Timeout(d.RequestTimeout))

	h := health{db: d.DB, version: d.Version, started: d.Started}
	// Not /healthz: Google's front end in front of Cloud Run answers that path
	// itself with a 404, so it never reaches us.
	r.Get("/health", h.live)
	r.Head("/health", h.live)
	r.Get("/ready", h.ready)

	r.Group(func(r chi.Router) {
		r.Use(rateLimit(d.RateLimitPerMin))
		r.Route("/v1", func(r chi.Router) {
			if d.Mount != nil {
				d.Mount(r)
			}
		})
	})

	if d.MountHooks != nil {
		r.Group(func(r chi.Router) {
			r.Use(internalRateLimit(hooksRatePerMin))
			r.Route("/hooks/v1", d.MountHooks)
		})
	}

	if d.MountInternal != nil {
		r.Group(func(r chi.Router) {
			r.Use(internalRateLimit(internalRatePerMin))
			r.Route("/internal/v1", d.MountInternal)
		})
	}

	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		Error(w, r, http.StatusNotFound, "NOT_FOUND", "This address does not exist.", nil)
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		Error(w, r, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "This method is not allowed here.", nil)
	})
	return r
}
