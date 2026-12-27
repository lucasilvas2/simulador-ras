package messaging

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"sync"

	amqp "github.com/rabbitmq/amqp091-go"
)

type RabbitMQ struct {
	conn           *amqp.Connection
	consumeChannel *amqp.Channel
	publishChannel *amqp.Channel
	mu             sync.Mutex
}

const (
	ExchangeName                 = "ras.simulation.events"
	ExchangeDLX                  = "ras.simulation.dlx"
	EngineCommandsStartQueue     = "engine.commands.start"
	EngineCommandsStartDLQQueue  = "engine.commands.start.dlq"
	RoutingKeyCommandStart       = "simulation.command.start"
	SimulationEngineConsumerName = "simulation-engine"
)

const DefaultPrefetchCount = 10

func Connect(url string) (*RabbitMQ, error) {
	conn, err := amqp.Dial(url)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to RabbitMQ: %w", err)
	}
	consumeChannel, err := conn.Channel()
	if err != nil {
		conn.Close()
		return nil, fmt.Errorf("failed to open consume channel: %w", err)
	}
	publishChannel, err := conn.Channel()
	if err != nil {
		consumeChannel.Close()
		conn.Close()
		return nil, fmt.Errorf("failed to open publish channel: %w", err)
	}

	return &RabbitMQ{
		conn:           conn,
		consumeChannel: consumeChannel,
		publishChannel: publishChannel,
	}, nil
}

func (r *RabbitMQ) Close() error {
	var firstErr error

	if r.consumeChannel != nil {
		if err := r.consumeChannel.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
	}

	if r.publishChannel != nil {
		if err := r.publishChannel.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
	}

	if r.conn != nil {
		if err := r.conn.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
	}

	return firstErr
}

func (r *RabbitMQ) SetupTopology() error {
	if err := r.consumeChannel.ExchangeDeclare(
		ExchangeName, // name
		"topic",      // type
		true,         // durable
		false,        // auto-deleted
		false,        // internal
		false,        // no-wait
		nil,          // arguments
	); err != nil {
		return fmt.Errorf("failed to declare exchange: %w", err)
	}

	// dead letter exchange
	if err := r.consumeChannel.ExchangeDeclare(
		ExchangeDLX, // name
		"topic",     // type
		true,        // durable
		false,       // auto-deleted
		false,       // internal
		false,       // no-wait
		nil,         // arguments
	); err != nil {
		return fmt.Errorf("failed to declare dead letter exchange: %w", err)
	}

	// fila de DLQ
	if _, err := r.consumeChannel.QueueDeclare(
		EngineCommandsStartDLQQueue, // name
		true,                        // durable
		false,                       // delete when unused
		false,                       // exclusive
		false,                       // no-wait
		nil,                         // arguments
	); err != nil {
		return fmt.Errorf("failed to declare dead letter queue: %w", err)
	}

	args := amqp.Table{
		"x-dead-letter-exchange": ExchangeDLX,
	}
	if _, err := r.consumeChannel.QueueDeclare(
		EngineCommandsStartQueue, // name
		true,                     // durable
		false,                    // delete when unused
		false,                    // exclusive
		false,                    // no-wait
		args,                     // arguments
	); err != nil {
		return fmt.Errorf("failed to declare queue: %w", err)
	}

	if err := r.consumeChannel.QueueBind(
		EngineCommandsStartQueue, // queue name
		RoutingKeyCommandStart,   // routing key
		ExchangeName,             // exchange
		false,                    // no-wait
		nil,                      // arguments
	); err != nil {
		return fmt.Errorf("failed to bind queue: %w", err)
	}

	if err := r.consumeChannel.QueueBind(
		EngineCommandsStartDLQQueue, // queue name
		RoutingKeyCommandStart,      // routing key
		ExchangeDLX,                 // exchange
		false,                       // no-wait
		nil,                         // arguments
	); err != nil {
		return fmt.Errorf("failed to bind dead letter queue: %w", err)
	}

	return nil
}

func (r *RabbitMQ) StartConsuming(ctx context.Context, onStart func(StartCommand)) error {
	if err := r.consumeChannel.Qos(DefaultPrefetchCount, 0, false); err != nil {
		return fmt.Errorf("failed to set QoS: %w", err)
	}

	msgs, err := r.consumeChannel.Consume(
		EngineCommandsStartQueue,     // queue
		SimulationEngineConsumerName, // consumer
		false,                        // auto-ack
		false,                        // exclusive
		false,                        // no-local
		false,                        // no-wait
		nil,                          // args
	)
	if err != nil {
		return fmt.Errorf("failed to consume messages: %w", err)
	}

	for {
		select {
		case <-ctx.Done():
			return nil

		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("channel closed")
			}

			var cmd StartCommand
			if err := json.Unmarshal(msg.Body, &cmd); err != nil || cmd.RunID == "" {
				log.Printf("Mensagem inválida enviada para DLQ (err=%v): %s", err, string(msg.Body))
				if nackErr := msg.Nack(false, false); nackErr != nil {
					log.Printf("Failed to nack message: %v", nackErr)
				}
				continue
			}

			log.Printf("StartCommand recebido: runId=%s fishCount=%d durationMin=%d",
				cmd.RunID, cmd.Batch.FishCount, cmd.Simulation.DurationSimulatedMinutes)

			if onStart != nil {
				onStart(cmd)
			}

			if err := msg.Ack(false); err != nil {
				log.Printf("Failed to acknowledge message: %v", err)
			}
		}
	}
}

// PublishJSON serializa o payload em JSON e publica na exchange principal de forma thread-safe.
func (r *RabbitMQ) PublishJSON(ctx context.Context, routingKey string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("failed to marshal payload for %s: %w", routingKey, err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	return r.publishChannel.PublishWithContext(
		ctx,
		ExchangeName, // exchange
		routingKey,   // routing key
		false,        // mandatory
		false,        // immediate
		amqp.Publishing{
			ContentType:  "application/json",
			DeliveryMode: amqp.Persistent,
			Body:         body,
		},
	)
}
