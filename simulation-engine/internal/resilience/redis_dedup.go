package resilience

import (
	"context"
	"fmt"
	"log"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"

	"simulador-ras/simulation-engine/internal/simulation"
)

const (
	defaultRedisTimeout    = 150 * time.Millisecond
	defaultDedupTTL        = 30 * time.Second
	defaultFailureCooldown = 1 * time.Second
)

var _ simulation.AlertDeduplicator = (*RedisAlertDeduplicator)(nil)

// RedisAlertDeduplicator deduplica alertas via Redis SET NX EX com fallback em memória.
type RedisAlertDeduplicator struct {
	client           *redis.Client
	ttl              time.Duration
	timeout          time.Duration
	failureCooldown  time.Duration
	mu               sync.Mutex
	unavailableUntil time.Time
	fallback         map[string]time.Time
}

// NewRedisAlertDeduplicator cria um deduplicador de alertas com TTL configurável e timeout curto (150ms).
func NewRedisAlertDeduplicator(addr string, ttl time.Duration) *RedisAlertDeduplicator {
	return NewRedisAlertDeduplicatorWithPassword(addr, "", ttl)
}

// NewRedisAlertDeduplicatorWithPassword cria um deduplicador de alertas com senha Redis, TTL configurável e timeout curto (150ms).
func NewRedisAlertDeduplicatorWithPassword(addr, password string, ttl time.Duration) *RedisAlertDeduplicator {
	if ttl <= 0 {
		ttl = defaultDedupTTL
	}
	client := redis.NewClient(&redis.Options{
		Addr:         addr,
		Password:     password,
		MaxRetries:   -1,
		DialTimeout:  defaultRedisTimeout,
		ReadTimeout:  defaultRedisTimeout,
		WriteTimeout: defaultRedisTimeout,
	})
	return &RedisAlertDeduplicator{
		client:          client,
		ttl:             ttl,
		timeout:         defaultRedisTimeout,
		failureCooldown: defaultFailureCooldown,
		fallback:        make(map[string]time.Time),
	}
}

// ShouldEmit verifica se o alerta pode ser emitido para a chave de execução/tipo/severidade.
func (d *RedisAlertDeduplicator) ShouldEmit(ctx context.Context, runID string, alertType string, severity string) (bool, error) {
	key := fmt.Sprintf("ras:alert:dedup:%s:%s:%s", runID, alertType, severity)

	if d.inFailureCooldown() {
		return d.shouldEmitFallback(key), nil
	}

	opCtx, cancel := context.WithTimeout(ctx, d.timeout)
	defer cancel()

	acquired, err := d.client.SetNX(opCtx, key, "1", d.ttl).Result()
	if err == nil {
		return acquired, nil
	}

	d.markUnavailable()
	log.Printf("[resilience] Redis indisponível ao deduplicar alerta (%s): %v; usando fallback em memória", key, err)
	return d.shouldEmitFallback(key), nil
}

func (d *RedisAlertDeduplicator) inFailureCooldown() bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	return time.Now().Before(d.unavailableUntil)
}

func (d *RedisAlertDeduplicator) markUnavailable() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.unavailableUntil = time.Now().Add(d.failureCooldown)
}

func (d *RedisAlertDeduplicator) shouldEmitFallback(key string) bool {
	now := time.Now()

	d.mu.Lock()
	defer d.mu.Unlock()

	if expiresAt, exists := d.fallback[key]; exists && now.Before(expiresAt) {
		return false
	}

	for k, expiresAt := range d.fallback {
		if !now.Before(expiresAt) {
			delete(d.fallback, k)
		}
	}

	d.fallback[key] = now.Add(d.ttl)
	return true
}

// Close encerra as conexões do cliente Redis subjacente.
func (d *RedisAlertDeduplicator) Close() error {
	if d.client == nil {
		return nil
	}
	return d.client.Close()
}
