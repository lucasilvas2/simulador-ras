package config

import (
	"os"
	"strconv"
)

// Config reúne as configurações de infraestrutura do simulation-engine.
type Config struct {
	RabbitMQURL          string
	RedisAddr            string
	RedisPassword        string
	AlertDedupTTLSeconds int
}

// Load lê as variáveis de ambiente ou aplica os valores padrão do docker-compose local.
func Load() Config {
	return Config{
		RabbitMQURL:          getEnv("RABBITMQ_URL", "amqp://ras_user:ras_password@localhost:5672/"),
		RedisAddr:            getEnv("REDIS_ADDR", "localhost:6379"),
		RedisPassword:        getEnv("REDIS_PASSWORD", ""),
		AlertDedupTTLSeconds: getEnvInt("ALERT_DEDUP_TTL_SECONDS", 30),
	}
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
