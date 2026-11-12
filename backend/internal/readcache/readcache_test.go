package readcache

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"testing"
	"time"
)

type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) add(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

func newTest() (*Cache, *clock) {
	clk := &clock{t: time.Date(2026, 11, 12, 10, 0, 0, 0, time.UTC)}
	return New(true, clk.now), clk
}

func counting(val string, calls *int) func(context.Context) (string, error) {
	return func(context.Context) (string, error) { *calls++; return val, nil }
}

func TestLoadHitMissAndExpiry(t *testing.T) {
	c, clk := newTest()
	calls := 0
	ctx := context.Background()
	for i := 0; i < 3; i++ {
		v, err := Load(ctx, c, "k", Fixed[string]("t"), time.Hour, counting("a", &calls))
		if err != nil || v != "a" {
			t.Fatalf("load: %v %v", v, err)
		}
	}
	if calls != 1 {
		t.Fatalf("a hit must not call the loader, calls=%d", calls)
	}
	clk.add(DefaultTTL - time.Second)
	_, _ = Load(ctx, c, "k", Fixed[string](), time.Hour, counting("a", &calls))
	if calls != 1 {
		t.Fatal("still live one second before the TTL")
	}
	clk.add(time.Second)
	_, _ = Load(ctx, c, "k", Fixed[string](), time.Hour, counting("a", &calls))
	if calls != 2 {
		t.Fatal("expired at the TTL")
	}
}

func TestShorterMaxTTLWins(t *testing.T) {
	c, clk := newTest()
	calls := 0
	_, _ = Load(context.Background(), c, "k", Fixed[string](), 5*time.Second, counting("a", &calls))
	clk.add(5 * time.Second)
	_, _ = Load(context.Background(), c, "k", Fixed[string](), 5*time.Second, counting("a", &calls))
	if calls != 2 {
		t.Fatalf("maxTTL 5s must expire before the default, calls=%d", calls)
	}
}

func TestErrorsAreNeverCached(t *testing.T) {
	c, _ := newTest()
	notFound := errors.New("not found")
	calls := 0
	fail := func(context.Context) (string, error) { calls++; return "", notFound }
	for i := 0; i < 2; i++ {
		if _, err := Load(context.Background(), c, "k", Fixed[string](), time.Hour, fail); !errors.Is(err, notFound) {
			t.Fatalf("want the loader error, got %v", err)
		}
	}
	if calls != 2 || c.Stats().Entries != 0 {
		t.Fatalf("an error must not be stored: calls=%d entries=%d", calls, c.Stats().Entries)
	}
}

func TestPurgeRemovesOnlyMatchingTags(t *testing.T) {
	c, _ := newTest()
	c.Set(ProductKey("belt"), "belt", ProductTags("belt", "id-1"), 0)
	c.Set(ProductKey("hat"), "hat", ProductTags("hat", "id-2"), 0)
	c.Set(ProductListKey(24, ""), "list", []string{ProductListTag}, 0)
	c.Set(SiteKey, "site", []string{SiteTag}, 0)

	if n := c.PurgeTags([]string{"product:id-1"}); n != 1 {
		t.Fatalf("purge by id removed %d", n)
	}
	if _, ok := c.Get(ProductKey("belt")); ok {
		t.Fatal("belt must be gone (by id)")
	}
	if n := c.PurgeTags([]string{"product:hat"}); n != 1 {
		t.Fatalf("purge by slug removed %d", n)
	}
	if n := c.PurgeTags([]string{"products"}); n != 1 {
		t.Fatalf("purge of the list removed %d", n)
	}
	if n := c.PurgeTags([]string{"collection:x", "nothing"}); n != 0 {
		t.Fatalf("unknown tags removed %d", n)
	}
	if _, ok := c.Get(SiteKey); !ok {
		t.Fatal("the site must survive product purges")
	}
}

func TestCapEvictsExpiredThenOldest(t *testing.T) {
	c, clk := newTest()
	for i := 0; i < MaxEntries; i++ {
		c.Set("k"+strconv.Itoa(i), i, []string{"t" + strconv.Itoa(i)}, 0)
		clk.add(time.Millisecond)
	}
	c.Set("new", 1, nil, 0)
	if got := c.Stats().Entries; got != MaxEntries {
		t.Fatalf("entries = %d, want %d", got, MaxEntries)
	}
	if _, ok := c.Get("k0"); ok {
		t.Fatal("the oldest entry must go first")
	}
	if _, ok := c.Get("new"); !ok {
		t.Fatal("the new entry must be stored")
	}
	if len(c.byTag["t0"]) != 0 {
		t.Fatal("the evicted entry's tag index must be cleaned")
	}
}

func TestStaleWriteGuard(t *testing.T) {
	c, _ := newTest()
	started, release := make(chan struct{}), make(chan struct{})
	done := make(chan struct{})
	go func() {
		_, _ = Load(context.Background(), c, ProductKey("belt"), Fixed[string](ProductTags("belt", "id-1")...), time.Hour, func(context.Context) (string, error) {
			close(started)
			<-release
			return "old price", nil
		})
		close(done)
	}()
	<-started
	c.PurgeTags([]string{"product:id-1"})
	close(release)
	<-done
	if _, ok := c.Get(ProductKey("belt")); ok {
		t.Fatal("a load that began before a purge must not store its old result")
	}
}

func TestOffSwitchAlwaysLoads(t *testing.T) {
	c := New(false, nil)
	calls := 0
	for i := 0; i < 3; i++ {
		_, _ = Load(context.Background(), c, "k", Fixed[string](), time.Hour, counting("a", &calls))
	}
	if calls != 3 || c.Stats().Entries != 0 {
		t.Fatalf("off: calls=%d entries=%d", calls, c.Stats().Entries)
	}
	var none *Cache
	if v, err := Load(context.Background(), none, "k", Fixed[string](), time.Hour, counting("b", &calls)); err != nil || v != "b" {
		t.Fatal("a nil cache must just call the loader")
	}
	if none.PurgeTags([]string{"x"}) != 0 {
		t.Fatal("a nil cache purges nothing")
	}
}

func TestConcurrentLoadAndPurge(t *testing.T) {
	c := New(true, nil)
	var wg sync.WaitGroup
	for i := 0; i < 50; i++ {
		wg.Add(2)
		go func(i int) {
			defer wg.Done()
			key := ProductKey("p" + strconv.Itoa(i%5))
			_, _ = Load(context.Background(), c, key, Fixed[int](ProductTags("p"+strconv.Itoa(i%5), "id")...), 0, func(context.Context) (int, error) { return i, nil })
		}(i)
		go func() {
			defer wg.Done()
			c.PurgeTags([]string{"product:id", "products"})
		}()
	}
	wg.Wait()
}
