package resilience

import (
	"context"
	"testing"
	"time"
)

func TestRedisAlertDeduplicator_FallbackOnUnavailableRedis(t *testing.T) {
	// Porta inválida força timeout/erro e aciona o fallback em memória.
	dedup := NewRedisAlertDeduplicator("127.0.0.1:0", 80*time.Millisecond)
	defer func() { _ = dedup.Close() }()

	ctx := context.Background()
	ok, err := dedup.ShouldEmit(ctx, "run-1", "DOBelowCriticalThreshold", "CRITICAL")
	if err != nil || !ok {
		t.Fatalf("expected first emit allowed via fallback, got ok=%v err=%v", ok, err)
	}

	ok2, err := dedup.ShouldEmit(ctx, "run-1", "DOBelowCriticalThreshold", "CRITICAL")
	if err != nil || ok2 {
		t.Fatalf("expected duplicate blocked during TTL, got ok=%v err=%v", ok2, err)
	}

	time.Sleep(100 * time.Millisecond)
	ok3, err := dedup.ShouldEmit(ctx, "run-1", "DOBelowCriticalThreshold", "CRITICAL")
	if err != nil || !ok3 {
		t.Fatalf("expected emit allowed after TTL expiration, got ok=%v err=%v", ok3, err)
	}
}
