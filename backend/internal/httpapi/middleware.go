package httpapi

import (
	"crypto/subtle"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/cors"
	"github.com/go-chi/httprate"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

// OriginHeader is added by our Cloudflare Worker to every request it passes on.
const OriginHeader = "X-Norave-Origin"

// originLock refuses any request that did not come through our Cloudflare
// Worker, so the public run.app address cannot bypass Cloudflare. It is off
// when no secret is set (local development). Mission Control's calls to
// /internal/v1/ come straight to this address and are let through here: each
// one must carry a valid HMAC signature, checked by the internal handler. Razorpay's
// webhooks under /hooks/v1/ likewise, checked against the webhook secret.
func originLock(secret string) func(http.Handler) http.Handler {
	want := []byte(secret)
	return func(next http.Handler) http.Handler {
		if secret == "" {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, internalPrefix) || strings.HasPrefix(r.URL.Path, hooksPrefix) {
				next.ServeHTTP(w, r)
				return
			}
			got := []byte(r.Header.Get(OriginHeader))
			if subtle.ConstantTimeCompare(got, want) != 1 {
				Error(w, r, http.StatusForbidden, "DIRECT_ACCESS_REFUSED", "This address only answers through the NORAVÉ website.", nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// securityHeaders sets safe defaults for a JSON API. Handlers that serve
// cacheable public data override Cache-Control.
func securityHeaders(hsts bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("X-Frame-Options", "DENY")
			h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
			h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
			h.Set("Cross-Origin-Resource-Policy", "same-site")
			h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
			h.Set("Cache-Control", "no-store")
			if hsts {
				h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
			}
			next.ServeHTTP(w, r)
		})
	}
}

func corsHandler(origins []string) func(http.Handler) http.Handler {
	return cors.Handler(cors.Options{
		AllowedOrigins:   origins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Content-Type", "X-Request-ID", "X-CSRF-Token", "Idempotency-Key"},
		ExposedHeaders:   []string{"X-Request-ID", "Retry-After"},
		AllowCredentials: true,
		MaxAge:           600,
	})
}

// bodyLimit caps every request body, even for handlers that read it without Decode.
func bodyLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.ContentLength > MaxBodyBytes {
			Error(w, r, http.StatusRequestEntityTooLarge, "BODY_TOO_LARGE", "The request is too large.", nil)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
		next.ServeHTTP(w, r)
	})
}

// websiteServerFactor is how much larger the website server's allowance is than one shopper's. Its pages are
// cached, so it asks only when a cache runs out, but it asks for every shopper at once.
const websiteServerFactor = 50

// rateLimit is the general limit. A shopper (the Worker always names their address) gets perMin a minute, an IPv6
// network counted as one. A request with no shopper address can only be the store's own website server, because
// the origin lock lets nothing else in: it gets its own, larger allowance, so one shopper repeating a search can
// never use up an allowance every other shopper's pages depend on. Login, codes and checkout get their own
// tighter limits on their routes (Redis backed from S5c on).
func rateLimit(perMin int) func(http.Handler) http.Handler {
	shopper := limitBy(perMin, func(r *http.Request) string { return networkKey(logging.ClientIP(r)) })
	server := limitBy(perMin*websiteServerFactor, func(*http.Request) string { return "website-server" })
	return func(next http.Handler) http.Handler {
		forShopper, forServer := shopper(next), server(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if fromWebsiteServer(r) {
				forServer.ServeHTTP(w, r)
				return
			}
			forShopper.ServeHTTP(w, r)
		})
	}
}

// fromWebsiteServer is true when no shopper address came with the request: the Worker sets one on everything it
// passes on, and the website server sets one only when it asks on a shopper's behalf.
func fromWebsiteServer(r *http.Request) bool {
	return strings.TrimSpace(r.Header.Get(logging.EdgeClientIPHeader)) == "" && strings.TrimSpace(r.Header.Get("CF-Connecting-IP")) == ""
}

// RateLimit is a per address limit a single route can add on top of the general one.
func RateLimit(perMin int) func(http.Handler) http.Handler {
	return limitBy(perMin, func(r *http.Request) string { return logging.ClientIP(r) })
}

// RateLimitNetwork is RateLimit for routes where spam is the risk (joining a list). An IPv6 visitor owns a whole /64,
// so keying on the full address lets one person rotate through billions of "different" addresses; here every
// address in the same /64 shares one allowance. IPv4 is keyed on the address itself.
func RateLimitNetwork(perMin int) func(http.Handler) http.Handler {
	return limitBy(perMin, func(r *http.Request) string { return networkKey(logging.ClientIP(r)) })
}

// RateLimitBy is a limit keyed by something of the request's own, such as the hash of a shopper's session, so
// shoppers behind one shared mobile address never use up each other's allowance.
func RateLimitBy(perMin int, key func(r *http.Request) string) func(http.Handler) http.Handler {
	return limitBy(perMin, key)
}

// NetworkOf is the shopper's network as the rate limits see it: the address, or for IPv6 the /64 it sits in.
func NetworkOf(r *http.Request) string { return networkKey(logging.ClientIP(r)) }

// WideNetworkOf is the shopper's network for the redeem code guesses (Phase 7): IPv6 widened to the /48 a provider
// often hands one home, so moving between its /64s does not give a fresh day of tries.
func WideNetworkOf(r *http.Request) string { return prefixKey(logging.ClientIP(r), 48) }

// networkKey is the address, or for IPv6 the /64 it sits in. Anything that is not an address is kept as it is.
func networkKey(ip string) string { return prefixKey(ip, 64) }

func prefixKey(ip string, bits int) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil {
		return ip
	}
	addr = addr.Unmap()
	if addr.Is6() {
		if p, err := addr.Prefix(bits); err == nil {
			return p.String()
		}
	}
	return addr.String()
}

// internalRateLimit is the limit on /internal/v1. These calls skip the origin lock, so the forwarding
// headers cannot be trusted there: the limit is keyed on the connection's own address.
func internalRateLimit(perMin int) func(http.Handler) http.Handler {
	return limitBy(perMin, func(r *http.Request) string {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			return r.RemoteAddr
		}
		return host
	})
}

// hooksRateLimit limits outside services' webhooks per sender. They reach the API straight, so the sender is the
// last X-Forwarded-For entry, the one Google's front end adds and nobody can forge: a flood of fake calls from one
// place never uses up Razorpay's allowance.
func hooksRateLimit(perMin int) func(http.Handler) http.Handler {
	return limitBy(perMin, func(r *http.Request) string {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			if last := strings.TrimSpace(parts[len(parts)-1]); last != "" {
				return last
			}
		}
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			return r.RemoteAddr
		}
		return host
	})
}

func limitBy(perMin int, key func(r *http.Request) string) func(http.Handler) http.Handler {
	return httprate.LimitBy(perMin, time.Minute,
		func(r *http.Request) (string, error) { return key(r), nil },
		httprate.WithLimitHandler(func(w http.ResponseWriter, r *http.Request) {
			if w.Header().Get("Retry-After") == "" {
				w.Header().Set("Retry-After", strconv.Itoa(60))
			}
			Error(w, r, http.StatusTooManyRequests, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.", nil)
		}),
	)
}
