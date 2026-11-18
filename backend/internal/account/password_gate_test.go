package account

import (
	"errors"
	"testing"
	"time"
)

// With every place in the gate taken, a password check waits, goes on as soon as a place frees up, and gives up
// with ErrBusy if none frees up in time. The gate is always emptied again, even when the test fails.
func TestArgonGateCapsConcurrentHashes(t *testing.T) {
	held := 0
	take := func() { argonGate <- struct{}{}; held++ }
	free := func() { <-argonGate; held-- }
	t.Cleanup(func() {
		for held > 0 {
			free()
		}
	})
	wait := argonWait
	t.Cleanup(func() { argonWait = wait })
	for range cap(argonGate) {
		take()
	}

	argonWait = 50 * time.Millisecond
	if _, err := idKey([]byte("pw"), []byte("salt-salt-salt-1"), 1, 64, 1, 16); !errors.Is(err, ErrBusy) {
		t.Fatalf("with the gate full past the wait: %v, want ErrBusy", err)
	}

	argonWait = 5 * time.Second
	done := make(chan error, 1)
	go func() {
		_, err := idKey([]byte("pw"), []byte("salt-salt-salt-1"), 1, 64, 1, 16)
		done <- err
	}()
	select {
	case err := <-done:
		t.Fatalf("a hash ran while the gate was full: %v", err)
	case <-time.After(100 * time.Millisecond):
	}
	free()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("hash after a place freed up: %v", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("the hash did not run after a place freed up")
	}
}
