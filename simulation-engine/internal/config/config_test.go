package config

import "testing"

func TestLoad_DefaultAlertDedupTTL(t *testing.T) {
	cfg := Load()
	if cfg.AlertDedupTTLSeconds <= 0 {
		t.Fatalf("expected positive AlertDedupTTLSeconds, got %d", cfg.AlertDedupTTLSeconds)
	}
}

func TestLoad_RedisPassword(t *testing.T) {
	t.Setenv("REDIS_PASSWORD", "")
	cfg := Load()
	if cfg.RedisPassword != "" {
		t.Fatalf("expected empty RedisPassword by default, got %q", cfg.RedisPassword)
	}

	t.Setenv("REDIS_PASSWORD", "secret-pass")
	cfg = Load()
	if cfg.RedisPassword != "secret-pass" {
		t.Fatalf("expected RedisPassword %q, got %q", "secret-pass", cfg.RedisPassword)
	}
}
