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

func TestValidateProduction(t *testing.T) {
	t.Setenv("APP_ENV", "dev")
	if err := ValidateProduction(); err != nil {
		t.Fatalf("expected nil in dev mode, got %v", err)
	}

	t.Setenv("APP_ENV", "prod")
	t.Setenv("RABBITMQ_URL", "")
	t.Setenv("REDIS_PASSWORD", "")
	if err := ValidateProduction(); err == nil {
		t.Fatalf("expected error when RABBITMQ_URL missing in prod")
	}

	t.Setenv("RABBITMQ_URL", "amqp://user:pass@rabbitmq:5672/")
	if err := ValidateProduction(); err == nil {
		t.Fatalf("expected error when REDIS_PASSWORD missing in prod")
	}

	t.Setenv("REDIS_PASSWORD", "prod-redis-pass")
	if err := ValidateProduction(); err != nil {
		t.Fatalf("expected nil when prod credentials are set, got %v", err)
	}
}
