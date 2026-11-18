package account

import (
	"testing"
	"time"
)

// With every place in the gate taken, a password check waits, and goes on as soon as one place frees up.
func TestArgonGateCapsConcurrentHashes(t *testing.T) {
	for range cap(argonGate) {
		argonGate <- struct{}{}
	}
	done := make(chan struct{})
	go func() {
		idKey([]byte("pw"), []byte("salt-salt-salt-1"), 1, 64, 1, 16)
		close(done)
	}()
	select {
	case <-done:
		t.Fatal("a hash ran while the gate was full")
	case <-time.After(100 * time.Millisecond):
	}
	<-argonGate
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("the hash did not run after a place freed up")
	}
	for range cap(argonGate) - 1 {
		<-argonGate
	}
}
