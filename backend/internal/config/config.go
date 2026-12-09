// Package config reads every setting once at start up into a typed struct.
// Nothing else in the backend reads environment variables for app settings.
package config

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/internalcall"
)

// Environment names.
const (
	EnvDevelopment = "development"
	EnvStaging     = "staging"
	EnvProduction  = "production"
)

// Config is the store API's settings.
type Config struct {
	Env           string
	Port          int
	PublicBaseURL string
	CORSOrigins   []string
	DatabaseURL   string
	// MediaBaseURL is where published pictures live (MEDIA_PUBLIC_BASE_URL), no trailing slash.
	MediaBaseURL    string
	RequestTimeout  time.Duration
	ShutdownTimeout time.Duration
	RateLimitPerMin int
	// OriginSecret is the value our Cloudflare Worker sends in the origin
	// header. Empty in development turns the lock off.
	OriginSecret string
	// LiveNotifyURL (LIVE_NOTIFY_URL) is norave-live's /notify address and LiveSecret (LIVE_SECRET) its secret (S12g):
	// a payment, a shopper's cancel or complaint tells Mission Control's open screens at once. Both empty: no notes.
	LiveNotifyURL string
	LiveSecret    string
	// InternalKeys are the signing keys for calls from Mission Control
	// (INTERNAL_HMAC_KEYS). InternalKeysRaw is the text they came from, kept
	// only so the log scrubber can hide it.
	InternalKeys    internalcall.Keys
	InternalKeysRaw string
	// StoreSecretsKey opens the integration keys Mission Control saved for the store (STORE_SECRETS_KEY, base64).
	// Empty means no store secrets can be read (for example no Do not count devices).
	StoreSecretsKey string
	// ReadCache keeps the site and product reads in memory (READ_CACHE, on unless set to "off").
	ReadCache bool
	// GoogleIssuer is where shoppers sign in (GOOGLE_ISSUER). Outside development it must be Google itself; in
	// development it may point at the stand-in Google (cmd/devgoogle) on this machine.
	GoogleIssuer string
	// GoogleDevClientID and GoogleDevClientSecret are local fallbacks for the sign in keys, read only in development
	// (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET). Everywhere else the keys come from Mission Control's Integrations.
	GoogleDevClientID     string
	GoogleDevClientSecret string
	// DevMailAddr is the stand-in mail catcher (cmd/devmail) that every email goes to, read only in development
	// (DEV_MAIL_ADDR, a host:port on this computer), ahead of any saved keys. Everywhere else email goes by Resend or
	// Gmail, from Integrations.
	DevMailAddr string
	// DevShiprocketAddr is the stand-in Shiprocket (Mission Control's cmd/devshiprocket) the arrival days ask, read
	// only in development (DEV_SHIPROCKET_ADDR, a host:port on this computer). Everywhere else it is Shiprocket itself,
	// with the API user from Integrations.
	DevShiprocketAddr string
	// MarketingSend says who campaign emails may go to (MARKETING_SEND): "team" (the default) sends only to the
	// MarketingTeam addresses (MARKETING_TEAM, separated by commas or semicolons), so staging and local runs, which share the
	// development database, never mail a shopper; "everyone" is allowed on production only.
	MarketingSend string
	MarketingTeam []string
}

// The campaign email send modes.
const (
	MarketingTeam     = "team"
	MarketingEveryone = "everyone"
)

// GoogleAccounts is Google's own sign in address, the only one allowed outside development.
const GoogleAccounts = "https://accounts.google.com"

// minOriginSecret is the shortest origin secret accepted (a 32 byte random
// value encoded is longer than this).
const minOriginSecret = 32

// IsDev reports whether this is a local development run.
func (c Config) IsDev() bool { return c.Env == EnvDevelopment }

// LoadDotEnv loads backend/.env when it exists, without overriding variables
// already set (so PORT from the root dev script wins). Production has no
// .env file and reads only real environment variables.
func LoadDotEnv(path string) error {
	if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err := godotenv.Load(path); err != nil {
		return fmt.Errorf("load %s: %w", path, err)
	}
	return nil
}

// Load builds the config from getenv (os.Getenv in real runs) and validates it.
func Load(getenv func(string) string) (Config, error) {
	c := Config{
		Env:             strings.ToLower(strings.TrimSpace(getenv("APP_ENV"))),
		PublicBaseURL:   strings.TrimRight(strings.TrimSpace(getenv("PUBLIC_BASE_URL")), "/"),
		DatabaseURL:     strings.TrimSpace(getenv("DATABASE_URL")),
		MediaBaseURL:    strings.TrimRight(strings.TrimSpace(getenv("MEDIA_PUBLIC_BASE_URL")), "/"),
		OriginSecret:    strings.TrimSpace(getenv("ORIGIN_SECRET")),
		StoreSecretsKey: strings.TrimSpace(getenv("STORE_SECRETS_KEY")),
		RequestTimeout:  15 * time.Second,
		ShutdownTimeout: 20 * time.Second,
		RateLimitPerMin: 120,
		ReadCache:       !strings.EqualFold(strings.TrimSpace(getenv("READ_CACHE")), "off"),
		GoogleIssuer:    strings.TrimRight(strings.TrimSpace(getenv("GOOGLE_ISSUER")), "/"),
	}
	if c.GoogleIssuer == "" {
		c.GoogleIssuer = GoogleAccounts
	}
	if c.Env == "" {
		c.Env = EnvDevelopment
	}
	var errs []error
	switch c.Env {
	case EnvDevelopment, EnvStaging, EnvProduction:
	default:
		errs = append(errs, fmt.Errorf("APP_ENV must be development, staging or production, got %q", c.Env))
	}

	port, err := intOr(getenv("PORT"), 8100)
	if err != nil || port < 1 || port > 65535 {
		errs = append(errs, fmt.Errorf("PORT must be a number from 1 to 65535"))
	}
	c.Port = port

	if n, err := intOr(getenv("RATE_LIMIT_PER_MIN"), 120); err != nil || n < 1 {
		errs = append(errs, fmt.Errorf("RATE_LIMIT_PER_MIN must be a positive number"))
	} else {
		c.RateLimitPerMin = n
	}

	for _, o := range strings.Split(getenv("CORS_ALLOWED_ORIGINS"), ",") {
		o = strings.TrimRight(strings.TrimSpace(o), "/")
		if o == "" {
			continue
		}
		u, err := url.Parse(o)
		if err != nil || u.Scheme == "" || u.Host == "" || u.Path != "" {
			errs = append(errs, fmt.Errorf("CORS_ALLOWED_ORIGINS has a bad origin %q (use scheme://host[:port])", o))
			continue
		}
		c.CORSOrigins = append(c.CORSOrigins, o)
	}

	c.InternalKeysRaw = strings.TrimSpace(getenv("INTERNAL_HMAC_KEYS"))
	if keys, err := internalcall.ParseKeys(c.InternalKeysRaw); err != nil {
		errs = append(errs, err)
	} else {
		c.InternalKeys = keys
	}

	if c.OriginSecret != "" && len(c.OriginSecret) < minOriginSecret {
		errs = append(errs, fmt.Errorf("ORIGIN_SECRET must be at least %d characters", minOriginSecret))
	}
	// A development run is only ever on this computer: never on Cloud Run (K_SERVICE is set there) and never behind the
	// Worker (ORIGIN_SECRET). So a missing APP_ENV in production can never open the stand-in Google or the local keys.
	localDev := c.IsDev() && strings.TrimSpace(getenv("K_SERVICE")) == "" && c.OriginSecret == ""
	if c.IsDev() && !localDev {
		errs = append(errs, fmt.Errorf("APP_ENV is development but this is not a local run: set APP_ENV to staging or production"))
	}
	if localDev {
		c.GoogleDevClientID = strings.TrimSpace(getenv("GOOGLE_OAUTH_CLIENT_ID"))
		c.GoogleDevClientSecret = strings.TrimSpace(getenv("GOOGLE_OAUTH_CLIENT_SECRET"))
		if a := strings.TrimSpace(getenv("DEV_MAIL_ADDR")); a != "" {
			if host, _, err := net.SplitHostPort(a); err != nil || (host != "127.0.0.1" && host != "localhost") {
				errs = append(errs, fmt.Errorf("DEV_MAIL_ADDR must be a port on this computer, like 127.0.0.1:8191"))
			} else {
				c.DevMailAddr = a
			}
		}
		if a := strings.TrimSpace(getenv("DEV_SHIPROCKET_ADDR")); a != "" {
			if host, _, err := net.SplitHostPort(a); err != nil || (host != "127.0.0.1" && host != "localhost") {
				errs = append(errs, fmt.Errorf("DEV_SHIPROCKET_ADDR must be a port on this computer, like 127.0.0.1:8193"))
			} else {
				c.DevShiprocketAddr = a
			}
		}
		if u, err := url.Parse(c.GoogleIssuer); err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
			errs = append(errs, fmt.Errorf("GOOGLE_ISSUER must be an http(s) URL"))
		}
	} else if c.GoogleIssuer != GoogleAccounts {
		errs = append(errs, fmt.Errorf("GOOGLE_ISSUER must be %s outside development", GoogleAccounts))
	}
	if !c.IsDev() {
		// The Google sign in return address is built from it, so it must be the store's own https address.
		if u, err := url.Parse(c.PublicBaseURL); err != nil || u.Scheme != "https" || u.Host == "" {
			errs = append(errs, fmt.Errorf("PUBLIC_BASE_URL must be the store's https address outside development"))
		}
		if c.OriginSecret == "" {
			errs = append(errs, fmt.Errorf("ORIGIN_SECRET is required outside development"))
		}
		if c.DatabaseURL == "" {
			errs = append(errs, fmt.Errorf("DATABASE_URL is required outside development"))
		}
		if len(c.InternalKeys) == 0 {
			errs = append(errs, fmt.Errorf("INTERNAL_HMAC_KEYS is required outside development"))
		}
		for _, o := range c.CORSOrigins {
			if !strings.HasPrefix(o, "https://") {
				errs = append(errs, fmt.Errorf("CORS origin %q must use https outside development", o))
			}
		}
	}
	switch c.MarketingSend = strings.ToLower(strings.TrimSpace(getenv("MARKETING_SEND"))); c.MarketingSend {
	case "":
		c.MarketingSend = MarketingTeam
	case MarketingTeam:
	case MarketingEveryone:
		if c.Env != EnvProduction {
			errs = append(errs, fmt.Errorf("MARKETING_SEND=everyone is for production only: other runs share the development database"))
		}
	default:
		errs = append(errs, fmt.Errorf("MARKETING_SEND must be team or everyone"))
	}
	// Commas or semicolons: Cloud Run's settings line splits on commas, so the deploy uses semicolons.
	for _, a := range strings.FieldsFunc(getenv("MARKETING_TEAM"), func(r rune) bool { return r == ',' || r == ';' }) {
		if a = strings.ToLower(strings.TrimSpace(a)); a != "" {
			if !strings.Contains(a, "@") {
				errs = append(errs, fmt.Errorf("MARKETING_TEAM must be email addresses separated by commas"))
				break
			}
			c.MarketingTeam = append(c.MarketingTeam, a)
		}
	}
	if c.DatabaseURL != "" {
		if u, err := url.Parse(c.DatabaseURL); err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") {
			errs = append(errs, fmt.Errorf("DATABASE_URL must be a postgres:// URL"))
		}
	}
	if c.MediaBaseURL != "" {
		if u, err := url.Parse(c.MediaBaseURL); err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
			errs = append(errs, fmt.Errorf("MEDIA_PUBLIC_BASE_URL must be an http(s) URL"))
		}
	}
	c.LiveNotifyURL = strings.TrimSpace(getenv("LIVE_NOTIFY_URL"))
	c.LiveSecret = strings.TrimSpace(getenv("LIVE_SECRET"))
	if c.LiveNotifyURL != "" || c.LiveSecret != "" {
		// Plain http only on a local run: the note carries the secret in its Authorization header.
		if u, err := url.Parse(c.LiveNotifyURL); err != nil || u.Host == "" || (u.Scheme != "https" && (!c.IsDev() || u.Scheme != "http")) {
			errs = append(errs, fmt.Errorf("LIVE_NOTIFY_URL must be the https address of norave-live's /notify"))
		} else if len(c.LiveSecret) < 32 {
			errs = append(errs, fmt.Errorf("LIVE_SECRET must be at least 32 characters when LIVE_NOTIFY_URL is set"))
		}
	}
	return c, errors.Join(errs...)
}

func intOr(s string, def int) (int, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return def, nil
	}
	return strconv.Atoi(s)
}
