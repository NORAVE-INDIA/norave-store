// Package readcache keeps the store's public reads (the site and products) in memory for a short time and
// forgets them the moment Mission Control says something changed. It lives in one process: with more than one
// instance, an instance that missed the change notice serves the old copy for at most DefaultTTL.
// A shared cache (Redis) would replace this one file.
package readcache

import (
	"context"
	"log/slog"
	"sync"
	"time"
)

// DefaultTTL is the longest anything stays cached, even when no change notice arrives.
const DefaultTTL = 30 * time.Second

// MaxEntries caps memory. It also bounds the number of cached product list pages.
const MaxEntries = 500

type entry struct {
	val     any
	expires time.Time
	added   time.Time
	tags    []string
}

// Cache is safe for concurrent use. A nil *Cache is valid and caches nothing.
type Cache struct {
	mu         sync.Mutex
	items      map[string]*entry
	byTag      map[string]map[string]struct{}
	generation uint64
	enabled    bool
	now        func() time.Time
}

// New returns a cache. enabled false (READ_CACHE=off) makes every Load call its loader. now is time.Now outside tests.
func New(enabled bool, now func() time.Time) *Cache {
	if now == nil {
		now = time.Now
	}
	return &Cache{items: map[string]*entry{}, byTag: map[string]map[string]struct{}{}, enabled: enabled, now: now}
}

// Get returns a live value.
func (c *Cache) Get(key string) (any, bool) {
	if c == nil || !c.enabled {
		return nil, false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.items[key]
	if !ok || !c.now().Before(e.expires) {
		return nil, false
	}
	return e.val, true
}

// Set stores a value under key with its tags for ttl (capped at DefaultTTL).
func (c *Cache) Set(key string, val any, tags []string, ttl time.Duration) {
	if c == nil || !c.enabled {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.setLocked(key, val, tags, ttl)
}

func (c *Cache) setLocked(key string, val any, tags []string, ttl time.Duration) {
	if ttl <= 0 || ttl > DefaultTTL {
		ttl = DefaultTTL
	}
	now := c.now()
	c.removeLocked(key)
	if len(c.items) >= MaxEntries {
		c.evictLocked(now)
	}
	c.items[key] = &entry{val: val, expires: now.Add(ttl), added: now, tags: tags}
	for _, t := range tags {
		if c.byTag[t] == nil {
			c.byTag[t] = map[string]struct{}{}
		}
		c.byTag[t][key] = struct{}{}
	}
}

// evictLocked makes room: expired entries first, then the oldest one.
func (c *Cache) evictLocked(now time.Time) {
	oldest, oldestAt := "", time.Time{}
	for k, e := range c.items {
		if !now.Before(e.expires) {
			c.removeLocked(k)
			continue
		}
		if oldest == "" || e.added.Before(oldestAt) {
			oldest, oldestAt = k, e.added
		}
	}
	if len(c.items) >= MaxEntries && oldest != "" {
		c.removeLocked(oldest)
	}
}

func (c *Cache) removeLocked(key string) {
	e, ok := c.items[key]
	if !ok {
		return
	}
	delete(c.items, key)
	for _, t := range e.tags {
		delete(c.byTag[t], key)
		if len(c.byTag[t]) == 0 {
			delete(c.byTag, t)
		}
	}
}

// PurgeTags removes every entry that carries one of the tags (exact match) and returns how many went.
// It also moves the generation on, so a read that started before this purge cannot store old data after it.
func (c *Cache) PurgeTags(tags []string) int {
	if c == nil {
		return 0
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.generation++
	n := 0
	for _, t := range tags {
		for k := range c.byTag[t] {
			c.removeLocked(k)
			n++
		}
	}
	return n
}

// Stats is a snapshot for logs and tests.
type Stats struct {
	Entries int
	Enabled bool
}

// Stats reports the current size.
func (c *Cache) Stats() Stats {
	if c == nil {
		return Stats{}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return Stats{Entries: len(c.items), Enabled: c.enabled}
}

// Fixed is the tags argument of Load when the tags do not depend on the loaded value.
func Fixed[T any](tags ...string) func(T) []string {
	return func(T) []string { return tags }
}

// Load returns the cached value for key, or runs loader once and caches its result for min(DefaultTTL, maxTTL),
// under the tags that tags picks from the result (a product's id is only known once it is read).
// Errors are never cached (not found and not published included), so a newly published product shows at once.
// A result is dropped when a purge happened while the loader ran.
func Load[T any](ctx context.Context, c *Cache, key string, tags func(T) []string, maxTTL time.Duration, loader func(context.Context) (T, error)) (T, error) {
	if c == nil || !c.enabled {
		return loader(ctx)
	}
	if v, ok := c.Get(key); ok {
		if t, ok := v.(T); ok {
			slog.DebugContext(ctx, "Store cache hit", "key", key)
			return t, nil
		}
	}
	slog.DebugContext(ctx, "Store cache miss", "key", key)
	c.mu.Lock()
	gen := c.generation
	c.mu.Unlock()
	val, err := loader(ctx)
	if err != nil {
		return val, err
	}
	c.mu.Lock()
	if c.generation == gen {
		c.setLocked(key, val, tags(val), maxTTL)
	}
	c.mu.Unlock()
	return val, nil
}
