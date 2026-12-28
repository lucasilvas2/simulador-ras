package config

import "testing"

func TestLoad_DefaultAlertDedupTTL(t *testing.T) {
	cfg := Load()
	if cfg.AlertDedupTTLSeconds <= 0 {
		t.Fatalf("expected positive AlertDedupTTLSeconds, got %d", cfg.AlertDedupTTLSeconds)
	}
}
