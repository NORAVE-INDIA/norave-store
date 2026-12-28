// Command api runs the NORAVE store API.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/bag"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/checkout"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/config"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/jobs"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/live"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/messages"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/pages"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/parcels"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/people"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/pincode"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/readcache"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/site"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/understand"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/visits"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/voice"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = "dev"

func main() {
	if err := run(); err != nil {
		slog.Error("store API could not start", "error", err)
		os.Exit(1)
	}
}

func run() error {
	if err := config.LoadDotEnv(".env"); err != nil {
		return err
	}
	logging.Init(logging.OptionsFromEnv("STORE", "36", os.Getenv))
	logging.InstallHTTPTransport()

	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return fmt.Errorf("settings: %w", err)
	}

	logging.RegisterSecrets(internalcall.RawSecrets(cfg.InternalKeysRaw)...)
	logging.RegisterSecrets(cfg.StoreSecretsKey)
	if len(cfg.InternalKeys) == 0 {
		slog.Warn("INTERNAL_HMAC_KEYS is not set, Mission Control change notices will be refused")
	}

	cache := readcache.New(cfg.ReadCache, nil)
	slog.Info("Store read cache ready", "ttl_seconds", int(readcache.DefaultTTL.Seconds()), "max_entries", readcache.MaxEntries, "enabled", cfg.ReadCache)

	var pinger httpapi.Pinger
	var products *catalog.Service
	var events internalcall.Recorder
	var siteDB site.Reader
	var drafts pages.DraftReader
	var counter *visits.Service
	var joiner *people.Service
	var bags *bag.Service
	var bagCodes bag.CodeStore
	var accounts *account.Service
	var shop *checkout.Service
	// mailings sends campaign emails and answers their unsubscribe links (Phase 15); nil without a database.
	var mailings *messages.Service
	// Live updates (S12g): Mission Control's open screens are told of every order change, the sweeps' included.
	liveNotes := live.New(cfg.LiveNotifyURL, cfg.LiveSecret)
	// parcelNews saves Shiprocket's scans of each parcel (tracking step T2); nil without a database.
	var parcelNews *parcels.Service
	// Voice search; it answers "not on" until the store secrets can be read and Groq's key is saved.
	voiceSearch := &voice.Handler{}
	// Reads long searches with Groq; without the Groq key it reads them with its own rules.
	searchReader := &understand.Reader{}
	// hourly is the store's clean up Mission Control asks for every hour; nil without a database.
	var hourly func(ctx context.Context) error
	// orderMail sends the shopper's email when Mission Control moves an order; nil while there is no database.
	var orderMail func(ctx context.Context, event, orderID string)
	if cfg.DatabaseURL == "" {
		slog.Warn("database not configured")
	} else {
		pool, err := db.Open(cfg.DatabaseURL, "norave-store-api")
		if err != nil {
			return err
		}
		hourly = func(ctx context.Context) error { return jobs.Hourly(ctx, dbq.New(pool), time.Now()) }
		defer pool.Close()
		pinger = pool
		if cfg.MediaBaseURL == "" {
			slog.Warn("MEDIA_PUBLIC_BASE_URL is empty, product pictures will not be shown")
		}
		searchReader.Bot = dbq.New(pool)
		products = catalog.NewService(dbq.New(pool), cfg.MediaBaseURL).WithCache(cache).WithReader(searchReader).WithSearchLog(dbq.New(pool))
		siteDB = dbq.New(pool)
		drafts = dbq.New(pool)
		events = internalcall.NewPGStore(pool)
		counter = &visits.Service{Store: visits.PGStore{Pool: pool}, OwnHosts: ownHosts(cfg.PublicBaseURL)}
		joiner = &people.Service{Store: people.PGStore{Pool: pool}}
		bags = &bag.Service{Store: bag.PGStore{Pool: pool, MediaBase: cfg.MediaBaseURL}}
		bagCodes = bag.PGStore{Pool: pool}
		accounts = &account.Service{Store: account.PGStore{Pool: pool},
			Google:      &account.OIDC{Issuer: cfg.GoogleIssuer, RedirectURL: cfg.PublicBaseURL + "/auth/google/callback"},
			DevKeys:     account.Keys{ClientID: cfg.GoogleDevClientID, ClientSecret: cfg.GoogleDevClientSecret},
			DevMailAddr: cfg.DevMailAddr, Cards: products.Cards}
		// The bag and Notify me ask the account who a session belongs to: "" when signed out, so they act as a guest.
		who := func(ctx context.Context, token string) (string, error) {
			id, err := accounts.Who(ctx, token)
			if errors.Is(err, account.ErrSignedOut) {
				return "", nil
			}
			return id, err
		}
		bags.Who, joiner.Who = who, who
		mailings = &messages.Service{Pool: pool, Send: accounts.SendMail, StoreURL: cfg.PublicBaseURL, MediaBase: cfg.MediaBaseURL,
			Everyone: cfg.MarketingSend == config.MarketingEveryone, Team: cfg.MarketingTeam}
		// The store's own test checkout lets a shopper mark an order paid without money, so it never runs on
		// production: there, checkout needs Razorpay or it refuses.
		shop = &checkout.Service{Store: checkout.PGStore{Pool: pool, MediaBase: cfg.MediaBaseURL}, HashToken: account.HashToken,
			AllowSimulator: cfg.Env == config.EnvDevelopment || cfg.Env == config.EnvStaging}
		// Order emails go through the same sender as sign in codes.
		mails := checkout.OrderMail{Store: checkout.PGStore{Pool: pool}, StoreURL: cfg.PublicBaseURL,
			Send: func(ctx context.Context, l checkout.Letter) error {
				m := account.Mail{To: l.To, Subject: l.Subject, Text: l.Text, HTML: l.HTML, ReplyTo: l.ReplyTo}
				if l.Invoice != nil {
					m.Files = []account.File{{Name: l.Invoice.FileName(), Type: "application/pdf", Data: l.Invoice.PDF}}
				}
				return accounts.SendMail(ctx, m)
			},
			Off: func(err error) bool { return errors.Is(err, account.ErrMailOff) }}
		// Live updates (S12g-2b): every change to an order also tells its own room, where the shopper's open order page
		// listens: paid, cancelled or refunded here, moved in Mission Control, or news from the courier.
		tellOrder := func(ctx context.Context, orderID string) {
			liveNotes.Send(ctx, checkout.OrderRoom(orderID), "orders", "")
		}
		shop.Notify = func(ctx context.Context, orderID, kind string) {
			mails.Notify(ctx, orderID, kind)
			tellOrder(ctx, orderID)
		}
		shop.NotifyQuestion = mails.NotifyQuestion
		shop.Changed = tellOrder
		parcelNews = &parcels.Service{Pool: pool, Changed: tellOrder}
		if cfg.DevShiprocketAddr != "" {
			parcelNews.Base, parcelNews.StandIn = "http://"+cfg.DevShiprocketAddr, true
			slog.Warn("Shiprocket points at a stand-in Shiprocket, for this computer only", "address", cfg.DevShiprocketAddr)
		}
		orderMail = func(ctx context.Context, event, orderID string) {
			if kind := checkout.MailKindOf(event); kind != "" {
				mails.Notify(ctx, orderID, kind)
			}
			tellOrder(ctx, orderID)
		}
		// A hosted server may get no time between requests, so Mission Control's hourly signal also lets unpaid
		// orders go and sends stuck refunds again, besides the five minute loop.
		cleanUp := hourly
		hourly = func(ctx context.Context) error {
			changed, serr := shop.Sweep(ctx)
			if serr != nil {
				slog.WarnContext(ctx, "Could not let unpaid orders go", "error", serr)
			}
			if _, err := mails.Resend(ctx, time.Now()); err != nil {
				slog.WarnContext(ctx, "Could not send failed order emails again", "error", err)
			}
			err := cleanUp(ctx)
			// Last, with its own 3 seconds, so a slow Shiprocket never holds up the clean ups; the next hour asks again.
			sweepCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			defer cancel()
			saved, serr := parcelNews.Sweep(sweepCtx, time.Now())
			if serr != nil {
				slog.WarnContext(ctx, "Could not ask Shiprocket about parcels with no news", "error", serr)
			}
			if changed+saved > 0 {
				liveNotes.Send(ctx, "mc", "orders", "")
			}
			return err
		}
		if cfg.StoreSecretsKey == "" {
			slog.Warn("STORE_SECRETS_KEY is not set, Do not count devices cannot be recognised and Google sign in and email keys cannot be read")
		} else if secrets, err := storesecrets.New(dbq.New(pool), cfg.StoreSecretsKey); err != nil {
			return fmt.Errorf("store secrets: %w", err)
		} else {
			counter.Secrets = secrets
			accounts.Secrets = secrets
			shop.Secrets = secrets
			parcelNews.Secrets = secrets
			voiceSearch.Secrets = secrets
			searchReader.Secrets = secrets
		}
		if cfg.GoogleIssuer != config.GoogleAccounts {
			slog.Warn("Google sign in points at a stand-in Google, for this computer only", "issuer", cfg.GoogleIssuer)
		}
		if cfg.IsDev() {
			go checkDatabase(pool, db.Name(pool))
		}
	}

	src, err := site.PickSource(cfg.IsDev(), siteDB)
	if err != nil {
		return err
	}

	handler := httpapi.NewRouter(httpapi.Deps{
		Env: cfg.Env, Version: version, CORSOrigins: cfg.CORSOrigins,
		RateLimitPerMin: cfg.RateLimitPerMin, RequestTimeout: cfg.RequestTimeout,
		DB: pinger, Started: time.Now(), OriginSecret: cfg.OriginSecret,
		MountHooks: func(r chi.Router) {
			// Live updates (S12g): a payment or a parcel step tells Mission Control's open screens at once.
			r.Use(liveNotes.After)
			if shop != nil {
				checkout.HookRoutes(r, &checkout.Handler{Service: shop})
			}
			if parcelNews != nil {
				parcels.HookRoutes(r, parcelNews)
			}
		},
		MountInternal: func(r chi.Router) {
			internalcall.Routes(r, &internalcall.Handler{Keys: cfg.InternalKeys, Store: events, Cache: cache, Hourly: hourly, Order: orderMail})
			if mailings != nil {
				messages.InternalRoutes(r, &messages.Handler{Service: mailings, Keys: cfg.InternalKeys})
			}
			if shop != nil {
				checkout.InternalRoutes(r, &checkout.Handler{Service: shop, Keys: cfg.InternalKeys, Book: &checkout.Book{Service: shop, Records: shop.Store.(checkout.Records)}})
			}
		},
		Mount: func(r chi.Router) {
			r.Use(liveNotes.After)
			pincode.Routes(r, &pincode.Finder{Client: &http.Client{Timeout: 4 * time.Second}, BackupURL: "https://api.postalpincode.in/pincode/", StateCode: checkout.StateCodeOf})
			site.Routes(r, src, cache)
			voice.Routes(r, voiceSearch)
			pages.Routes(r, src, cache, cfg.MediaBaseURL)
			pages.PreviewRoutes(r, cfg.InternalKeys, drafts, cfg.MediaBaseURL, time.Now)
			if counter != nil {
				visits.Routes(r, &visits.Handler{Service: counter})
			}
			if mailings != nil {
				messages.Routes(r, &messages.Handler{Service: mailings})
			}
			if joiner != nil {
				people.Routes(r, &people.Handler{Service: joiner})
			}
			if bags != nil {
				bag.Routes(r, &bag.Handler{Service: bags, Codes: bagCodes})
			}
			if accounts != nil {
				account.Routes(r, &account.Handler{Service: accounts})
				account.ShareRoutes(r, &account.Handler{Service: accounts})
			}
			if shop != nil {
				checkout.Routes(r, &checkout.Handler{Service: shop, Book: &checkout.Book{Service: shop, Records: shop.Store.(checkout.Records)}, CourierDays: courierDays(parcelNews)})
			}
			if products != nil {
				catalog.Routes(r, products)
			}
		},
	})

	// When a shopper last paid or changed an order: the five minute sweep runs only after one (see sweepWindow).
	var lastCheckout atomic.Int64
	srv := &http.Server{
		Addr:              ":" + strconv.Itoa(cfg.Port),
		Handler:           watchCheckout(handler, &lastCheckout),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 16,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if shop != nil {
		logging.Go(ctx, "unpaid orders", func() { sweepUnpaid(ctx, shop, liveNotes, &lastCheckout) })
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("server started", "name", "Store API", "addr", "http://localhost:"+strconv.Itoa(cfg.Port), "env", cfg.Env, "version", version)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		if err != nil {
			return fmt.Errorf("listen on port %d: %w", cfg.Port, err)
		}
	case <-ctx.Done():
	}

	start := time.Now()
	slog.Info("server stopping")
	shutCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutCtx); err != nil {
		return fmt.Errorf("shutdown: %w", err)
	}
	slog.Info("server stopped", "duration_ms", time.Since(start).Milliseconds())
	return nil
}

// sweepWindow is how long after the last payment or order change the five minute sweep keeps running: long enough
// to let an unpaid order go. Sweeping with nobody shopping woke the database every 5 minutes, so it never slept and
// production used up the free plan's hours (18 Dec 2026). Mission Control's hourly signal sweeps the rest.
const sweepWindow = checkout.StaleAfter + 10*time.Minute

// watchCheckout notes when a shopper or Mission Control last changed a payment or an order, the work the sweep waits for.
func watchCheckout(next http.Handler, last *atomic.Int64) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if r.Method != http.MethodGet && r.Method != http.MethodHead &&
			(strings.HasPrefix(p, "/v1/checkout/") || strings.HasPrefix(p, "/v1/orders/") || strings.HasPrefix(p, "/internal/v1/orders/")) {
			last.Store(time.Now().Unix())
		}
		next.ServeHTTP(w, r)
	})
}

// sweepDue is true while a payment or order change from the last sweepWindow may still need the sweep.
func sweepDue(last int64, now time.Time) bool {
	return last != 0 && now.Sub(time.Unix(last, 0)) <= sweepWindow
}

// sweepUnpaid lets orders go that were never paid, every 5 minutes while sweepDue, so their held stock returns.
func sweepUnpaid(ctx context.Context, shop *checkout.Service, notes *live.Notifier, last *atomic.Int64) {
	t := time.NewTicker(5 * time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-t.C:
			if !sweepDue(last.Load(), now) {
				continue
			}
			logging.Tick("unpaid orders", func(jctx context.Context) {
				n, err := shop.Sweep(jctx)
				if err != nil {
					slog.WarnContext(jctx, "Could not let unpaid orders go", "error", err)
				}
				if n > 0 {
					slog.InfoContext(jctx, "Orders let go or cancelled on request, their pieces are back on sale", "orders", n)
					notes.Send(jctx, "mc", "orders", "")
				}
			})
		}
	}
}

// checkDatabase pings once at start up in development so a wrong
// DATABASE_URL shows up straight away in the terminal.
func checkDatabase(pool httpapi.Pinger, name string) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	start := time.Now()
	if err := pool.Ping(ctx); err != nil {
		slog.Warn("database unreachable", "error", err)
		return
	}
	slog.Info("database ready", "database", name, "duration_ms", time.Since(start).Milliseconds())
}

// ownHosts is the store's own host from PUBLIC_BASE_URL, which is never counted as where a visit came from.
func ownHosts(publicBaseURL string) []string {
	u, err := url.Parse(publicBaseURL)
	if err != nil || u.Hostname() == "" {
		return nil
	}
	return []string{strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")}
}

// courierDays asks Shiprocket for the days to a pin code (5a4), with its own 6 seconds so a slow Shiprocket never
// holds the product page. Not set up is quiet; anything else is logged, and the page keeps the general window.
func courierDays(p *parcels.Service) func(ctx context.Context, pin string) (int, bool, bool) {
	if p == nil {
		return nil
	}
	return func(ctx context.Context, pin string) (int, bool, bool) {
		// Under the website's own 8 second wait, so a slow Shiprocket still answers "no day" in time.
		ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
		defer cancel()
		r, err := p.CourierDays(ctx, pin)
		if err != nil {
			if !errors.Is(err, parcels.ErrNotSetUp) {
				slog.WarnContext(ctx, "Shiprocket could not say the days to a pin code", "error", err)
			}
			return 0, false, false
		}
		return r.Days, r.Reaches, true
	}
}
