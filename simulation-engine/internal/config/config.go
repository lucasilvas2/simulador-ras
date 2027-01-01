package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
)

// Config reúne as configurações de infraestrutura do simulation-engine.
type Config struct {
	AppEnv               string
	RabbitMQURL          string
	RedisAddr            string
	RedisPassword        string
	AlertDedupTTLSeconds int
	OtelEndpoint         string
	MetricsAddr          string
}

// Load lê as variáveis de ambiente ou aplica os valores padrão do docker-compose local.
func Load() Config {
	return Config{
		AppEnv:               getEnv("APP_ENV", "dev"),
		RabbitMQURL:          getEnv("RABBITMQ_URL", "amqp://ras_user:ras_password@localhost:5672/"),
		RedisAddr:            getEnv("REDIS_ADDR", "localhost:6379"),
		RedisPassword:        getEnv("REDIS_PASSWORD", ""),
		AlertDedupTTLSeconds: getEnvInt("ALERT_DEDUP_TTL_SECONDS", 30),
		OtelEndpoint:         getEnv("OTEL_EXPORTER_OTLP_ENDPOINT", ""),
		MetricsAddr:          getEnv("METRICS_ADDR", ":9090"),
	}
}

// ValidateProduction exige credenciais explícitas quando APP_ENV=prod.
func ValidateProduction() error {
	if !strings.EqualFold(getEnv("APP_ENV", "dev"), "prod") {
		return nil
	}
	if strings.TrimSpace(os.Getenv("RABBITMQ_URL")) == "" {
		return errors.New("RABBITMQ_URL must be set when APP_ENV=prod")
	}
	if strings.TrimSpace(os.Getenv("REDIS_PASSWORD")) == "" {
		return errors.New("REDIS_PASSWORD must be set when APP_ENV=prod")
	}
	return nil
}

func getEnv(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok && value != "" {
		return value
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if value, ok := os.LookupEnv(key); ok && value != "" {
		if parsed, err := strconv.Atoi(value); err == nil && parsed > 0 {
			return parsed
		}
	}
	return fallback
}
