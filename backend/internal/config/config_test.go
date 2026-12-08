package config

import (
	"encoding/base64"
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestLoadDefaults(t *testing.T) {
	c, err := Load(env(map[string]string{}))
	if err != nil {
		t.Fatal(err)
	}
	if c.Env != EnvDevelopment || c.Port != 8100 || c.RateLimitPerMin != 120 || !c.IsDev() {
		t.Fatalf("bad defaults: %+v", c)
	}
}

func TestLoadParsesOrigins(t *testing.T) {
	c, err := Load(env(map[string]string{"PORT": "9000", "CORS_ALLOWED_ORIGINS": "http://localhost:3100/, http://127.0.0.1:3100"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 9000 || len(c.CORSOrigins) != 2 || c.CORSOrigins[0] != "http://localhost:3100" {
		t.Fatalf("bad parse: %+v", c)
	}
}

func TestLoadRejectsBadValues(t *testing.T) {
	cases := []struct {
		name string
		env  map[string]string
		want string
	}{
		{"bad env", map[string]string{"APP_ENV": "prod"}, "APP_ENV"},
		{"bad port", map[string]string{"PORT": "abc"}, "PORT"},
		{"port range", map[string]string{"PORT": "70000"}, "PORT"},
		{"bad origin", map[string]string{"CORS_ALLOWED_ORIGINS": "localhost:3100"}, "bad origin"},
		{"origin with path", map[string]string{"CORS_ALLOWED_ORIGINS": "http://a.com/x"}, "bad origin"},
		{"prod needs db", map[string]string{"APP_ENV": "production"}, "DATABASE_URL is required"},
		{"prod needs https", map[string]string{"APP_ENV": "production", "DATABASE_URL": "postgres://x/y", "CORS_ALLOWED_ORIGINS": "http://norave.in"}, "https"},
		{"db scheme", map[string]string{"DATABASE_URL": "mysql://x/y"}, "postgres://"},
		{"rate limit", map[string]string{"RATE_LIMIT_PER_MIN": "0"}, "RATE_LIMIT_PER_MIN"},
		{"staging needs origin secret", map[string]string{"APP_ENV": "staging", "DATABASE_URL": "postgres://x/y"}, "ORIGIN_SECRET"},
		{"origin secret too short", map[string]string{"ORIGIN_SECRET": "short"}, "ORIGIN_SECRET"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := Load(env(tc.env))
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("want error with %q, got %v", tc.want, err)
			}
		})
	}
}

func TestLoadDotEnvMissingFileIsFine(t *testing.T) {
	if err := LoadDotEnv(t.TempDir() + "/nope.env"); err != nil {
		t.Fatal(err)
	}
}

func TestLoadOriginSecret(t *testing.T) {
	secret := strings.Repeat("a", 40)
	c, err := Load(env(map[string]string{"APP_ENV": "staging", "PUBLIC_BASE_URL": "https://staging.example", "DATABASE_URL": "postgres://x/y", "ORIGIN_SECRET": secret, "INTERNAL_HMAC_KEYS": "k1:" + base64.StdEncoding.EncodeToString(make([]byte, 32))}))
	if err != nil {
		t.Fatal(err)
	}
	if c.OriginSecret != secret {
		t.Fatalf("origin secret not read")
	}
}

func TestLoadInternalKeys(t *testing.T) {
	key := "k1:" + base64.StdEncoding.EncodeToString(make([]byte, 32))
	base := map[string]string{"APP_ENV": "staging", "PUBLIC_BASE_URL": "https://staging.example", "DATABASE_URL": "postgres://x/y", "ORIGIN_SECRET": strings.Repeat("a", 40)}
	with := func(extra map[string]string) map[string]string {
		m := map[string]string{}
		for k, v := range base {
			m[k] = v
		}
		for k, v := range extra {
			m[k] = v
		}
		return m
	}
	c, err := Load(env(with(map[string]string{"INTERNAL_HMAC_KEYS": key})))
	if err != nil || len(c.InternalKeys) != 1 || c.InternalKeysRaw != key {
		t.Fatalf("good keys: %v %+v", err, c.InternalKeys)
	}
	if _, err := Load(env(with(nil))); err == nil || !strings.Contains(err.Error(), "INTERNAL_HMAC_KEYS") {
		t.Fatalf("missing keys outside development should fail, got %v", err)
	}
	if _, err := Load(env(with(map[string]string{"INTERNAL_HMAC_KEYS": "k1:short"}))); err == nil || strings.Contains(err.Error(), "k1:short") {
		t.Fatalf("a bad key list must stop the app without repeating it, got %v", err)
	}
	// Development may leave it empty.
	if c, err := Load(env(map[string]string{})); err != nil || len(c.InternalKeys) != 0 {
		t.Fatalf("development without keys: %v", err)
	}
}

func TestReadCacheIsOnUnlessOff(t *testing.T) {
	for _, tc := range []struct {
		val  string
		want bool
	}{{"", true}, {"on", true}, {"off", false}, {" OFF ", false}, {"no", true}} {
		c, err := Load(func(k string) string {
			if k == "READ_CACHE" {
				return tc.val
			}
			return ""
		})
		if err != nil {
			t.Fatal(err)
		}
		if c.ReadCache != tc.want {
			t.Errorf("READ_CACHE=%q gave %v", tc.val, tc.want)
		}
	}
}

func TestGoogleSignInGuards(t *testing.T) {
	key := "k1:" + base64.StdEncoding.EncodeToString(make([]byte, 32))
	staging := map[string]string{"APP_ENV": "staging", "PUBLIC_BASE_URL": "https://staging.example", "DATABASE_URL": "postgres://x/y",
		"ORIGIN_SECRET": strings.Repeat("a", 40), "INTERNAL_HMAC_KEYS": key}
	with := func(base, extra map[string]string) map[string]string {
		m := map[string]string{}
		for k, v := range base {
			m[k] = v
		}
		for k, v := range extra {
			m[k] = v
		}
		return m
	}
	c, err := Load(env(staging))
	if err != nil || c.GoogleIssuer != GoogleAccounts || c.GoogleDevClientID != "" {
		t.Fatalf("staging = %+v, %v", c, err)
	}
	if _, err := Load(env(with(staging, map[string]string{"GOOGLE_ISSUER": "http://localhost:8190"}))); err == nil || !strings.Contains(err.Error(), "GOOGLE_ISSUER") {
		t.Fatalf("a stand-in Google outside development must fail, got %v", err)
	}
	c, err = Load(env(with(staging, map[string]string{"GOOGLE_OAUTH_CLIENT_ID": "x", "GOOGLE_OAUTH_CLIENT_SECRET": "y"})))
	if err != nil || c.GoogleDevClientID != "" || c.GoogleDevClientSecret != "" {
		t.Fatalf("local keys must never be read outside development: %+v, %v", c, err)
	}
	for _, u := range []string{"", "http://staging.example", "staging.example"} {
		if _, err := Load(env(with(staging, map[string]string{"PUBLIC_BASE_URL": u}))); err == nil || !strings.Contains(err.Error(), "PUBLIC_BASE_URL") {
			t.Fatalf("PUBLIC_BASE_URL %q outside development must fail, got %v", u, err)
		}
	}
	// A run that says development but is on Cloud Run or behind the Worker is refused.
	for _, extra := range []map[string]string{{"K_SERVICE": "norave-store-api"}, {"ORIGIN_SECRET": strings.Repeat("b", 40)}} {
		if _, err := Load(env(with(map[string]string{"GOOGLE_ISSUER": "http://localhost:8190"}, extra))); err == nil || !strings.Contains(err.Error(), "not a local run") {
			t.Fatalf("development away from this computer (%v) must fail, got %v", extra, err)
		}
	}
	c, err = Load(env(map[string]string{"GOOGLE_ISSUER": "http://localhost:8190", "GOOGLE_OAUTH_CLIENT_ID": "x", "GOOGLE_OAUTH_CLIENT_SECRET": "y"}))
	if err != nil || c.GoogleIssuer != "http://localhost:8190" || c.GoogleDevClientID != "x" {
		t.Fatalf("a local development run = %+v, %v", c, err)
	}
}

// Campaign emails reach shoppers only on production; everywhere else only the team's addresses (Phase 15).
func TestLoadMarketingSend(t *testing.T) {
	c, err := Load(env(map[string]string{"MARKETING_TEAM": " Owner@Example.com; b@example.com,c@example.com "}))
	if err != nil {
		t.Fatal(err)
	}
	if c.MarketingSend != MarketingTeam || strings.Join(c.MarketingTeam, " ") != "owner@example.com b@example.com c@example.com" {
		t.Fatalf("send %q team %q", c.MarketingSend, c.MarketingTeam)
	}
	staging := map[string]string{"APP_ENV": "staging", "PUBLIC_BASE_URL": "https://staging.example", "DATABASE_URL": "postgres://x/y",
		"ORIGIN_SECRET": strings.Repeat("a", 40), "INTERNAL_HMAC_KEYS": "k1:" + base64.StdEncoding.EncodeToString(make([]byte, 32)),
		"MARKETING_SEND": "everyone"}
	if _, err := Load(env(staging)); err == nil || !strings.Contains(err.Error(), "production only") {
		t.Fatalf("everyone on staging: %v", err)
	}
	for _, bad := range []map[string]string{{"MARKETING_SEND": "all"}, {"MARKETING_TEAM": "not-an-address"}} {
		if _, err := Load(env(bad)); err == nil || !strings.Contains(err.Error(), "MARKETING_") {
			t.Fatalf("%v: %v", bad, err)
		}
	}
}
