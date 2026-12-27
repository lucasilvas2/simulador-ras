package config

import "os"

// Config reúne as configurações de infraestrutura do simulation-engine.
type Config struct {
	RabbitMQURL string
	RedisAddr   string
}

// Load lê as variáveis de ambiente ou aplica os valores padrão do docker-compose local.
func Load() Config {
	return Config{
		RabbitMQURL: getEnv("RABBITMQ_URL", "amqp://ras_user:ras_password@localhost:5672/"),
		RedisAddr:   getEnv("REDIS_ADDR", "localhost:6379"),
	}
}

func getEnv(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok && value != "" {
		return value
	}
	return fallback
}
