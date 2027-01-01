package messaging

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"simulador-ras/simulation-engine/internal/observability"
	"simulador-ras/simulation-engine/internal/simulation"
	"sync"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
	"go.opentelemetry.io/otel"
)

type RabbitMQ struct {
	conn           *amqp.Connection
	consumeChannel *amqp.Channel
	publishChannel *amqp.Channel
	mu             sync.Mutex
}

// DeliveryDecision representa a ação de acknowledgement após processar um comando.
type DeliveryDecision int

const (
	DeliveryAck DeliveryDecision = iota
	DeliveryRetry
	DeliveryDLQ
)

const (
	ExchangeName                    = "ras.simulation.events"
	ExchangeDLX                     = "ras.simulation.dlx"
	EngineCommandsStartQueue        = "engine.commands.start"
	EngineCommandsStartDLQQueue     = "engine.commands.start.dlq"
	EngineCommandsControlQueue      = "engine.commands.control"
	EngineCommandsControlDLQQueue   = "engine.commands.control.dlq"
	EngineCommandsInterveneQueue    = "engine.commands.intervene"
	EngineCommandsInterveneDLQQueue = "engine.commands.intervene.dlq"
	RoutingKeyCommandStart          = "simulation.command.start"
	RoutingKeyCommandControl        = "simulation.command.control"
	RoutingKeyCommandIntervene      = "simulation.command.intervene"
	RoutingKeyTelemetryTick         = "simulation.telemetry.tick"
	RoutingKeyAlertTriggered        = "simulation.alert.triggered"
	RoutingKeyEventApplied          = "simulation.event.applied"
	RoutingKeyRunCompleted          = "simulation.run.completed"
	SimulationEngineConsumerName    = "simulation-engine"
	MaxCommandRetries               = 5
	CommandRetryDelay               = 100 * time.Millisecond
)

// DecideCommandDelivery determina se a entrega deve receber Ack, Retry ou ir para DLQ.
func DecideCommandDelivery(err error, retryCount int, maxRetries int) DeliveryDecision {
	if err == nil || errors.Is(err, simulation.ErrRunFinished) {
		return DeliveryAck
	}
	if errors.Is(err, simulation.ErrRunNotFound) {
		if retryCount < maxRetries {
			return DeliveryRetry
		}
		return DeliveryDLQ
	}
	return DeliveryDLQ
}

const DefaultPrefetchCount = 10

func Connect(url string) (*RabbitMQ, error) {
	conn, err := amqp.Dial(url)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to RabbitMQ: %w", err)
	}
	consumeChannel, err := conn.Channel()
	if err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("failed to open consume channel: %w", err)
	}
	publishChannel, err := conn.Channel()
	if err != nil {
		_ = consumeChannel.Close()
		_ = conn.Close()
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

	bindings := []struct {
		queue      string
		dlq        string
		routingKey string
	}{
		{EngineCommandsStartQueue, EngineCommandsStartDLQQueue, RoutingKeyCommandStart},
		{EngineCommandsControlQueue, EngineCommandsControlDLQQueue, RoutingKeyCommandControl},
		{EngineCommandsInterveneQueue, EngineCommandsInterveneDLQQueue, RoutingKeyCommandIntervene},
	}

	args := amqp.Table{
		"x-dead-letter-exchange": ExchangeDLX,
	}

	for _, b := range bindings {
		if _, err := r.consumeChannel.QueueDeclare(
			b.dlq, // name
			true,  // durable
			false, // delete when unused
			false, // exclusive
			false, // no-wait
			nil,   // arguments
		); err != nil {
			return fmt.Errorf("failed to declare dead letter queue %s: %w", b.dlq, err)
		}

		if _, err := r.consumeChannel.QueueDeclare(
			b.queue, // name
			true,    // durable
			false,   // delete when unused
			false,   // exclusive
			false,   // no-wait
			args,    // arguments
		); err != nil {
			return fmt.Errorf("failed to declare queue %s: %w", b.queue, err)
		}

		if err := r.consumeChannel.QueueBind(
			b.queue,      // queue name
			b.routingKey, // routing key
			ExchangeName, // exchange
			false,        // no-wait
			nil,          // arguments
		); err != nil {
			return fmt.Errorf("failed to bind queue %s: %w", b.queue, err)
		}

		if err := r.consumeChannel.QueueBind(
			b.dlq,        // queue name
			b.routingKey, // routing key
			ExchangeDLX,  // exchange
			false,        // no-wait
			nil,          // arguments
		); err != nil {
			return fmt.Errorf("failed to bind dead letter queue %s: %w", b.dlq, err)
		}
	}

	return nil
}

// StartConsumingCommands consome as 3 filas de comando (start, control, intervene) em canais dedicados.
func (r *RabbitMQ) StartConsumingCommands(
	ctx context.Context,
	onStart func(context.Context, StartCommand),
	onControl func(context.Context, ControlCommand) error,
	onIntervene func(context.Context, InterveneCommand) error,
) error {
	consumeCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	errCh := make(chan error, 3)

	go func() {
		errCh <- r.StartConsuming(consumeCtx, onStart)
	}()
	go func() {
		errCh <- consumeCommandQueue(
			consumeCtx,
			r,
			EngineCommandsControlQueue,
			RoutingKeyCommandControl,
			SimulationEngineConsumerName+"-control",
			func(cmd ControlCommand) string { return cmd.RunID },
			onControl,
		)
	}()
	go func() {
		errCh <- consumeCommandQueue(
			consumeCtx,
			r,
			EngineCommandsInterveneQueue,
			RoutingKeyCommandIntervene,
			SimulationEngineConsumerName+"-intervene",
			func(cmd InterveneCommand) string { return cmd.RunID },
			onIntervene,
		)
	}()

	var firstErr error
	for i := 0; i < 3; i++ {
		if err := <-errCh; err != nil && firstErr == nil {
			firstErr = err
			cancel()
		}
	}
	return firstErr
}

func consumeCommandQueue[T any](
	ctx context.Context,
	r *RabbitMQ,
	queue string,
	routingKey string,
	consumerTag string,
	getRunID func(T) string,
	handler func(context.Context, T) error,
) error {
	ch, err := r.conn.Channel()
	if err != nil {
		return fmt.Errorf("failed to open consume channel for %s: %w", queue, err)
	}
	defer func() { _ = ch.Close() }()

	if err := ch.Qos(DefaultPrefetchCount, 0, false); err != nil {
		return fmt.Errorf("failed to set QoS for %s: %w", queue, err)
	}

	msgs, err := ch.Consume(
		queue,       // queue
		consumerTag, // consumer
		false,       // auto-ack
		false,       // exclusive
		false,       // no-local
		false,       // no-wait
		nil,         // args
	)
	if err != nil {
		return fmt.Errorf("failed to consume %s: %w", queue, err)
	}

	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("channel closed for %s", queue)
			}
			handleCommandDelivery(ctx, r, queue, routingKey, msg, getRunID, handler)
		}
	}
}

func observeAMQPDelivery(
	ctx context.Context,
	queue string,
	headers amqp.Table,
	fn func(context.Context) error,
) error {
	msgCtx := otel.GetTextMapPropagator().Extract(ctx, observability.AmqpHeaderCarrier(headers))
	msgCtx, span := otel.Tracer("simulation-engine/messaging").Start(msgCtx, "amqp.consume."+queue)
	defer span.End()

	if err := fn(msgCtx); err != nil {
		span.RecordError(err)
		return err
	}
	return nil
}

func handleCommandDelivery[T any](
	ctx context.Context,
	r *RabbitMQ,
	queue string,
	routingKey string,
	msg amqp.Delivery,
	getRunID func(T) string,
	handler func(context.Context, T) error,
) {
	_ = observeAMQPDelivery(ctx, queue, msg.Headers, func(msgCtx context.Context) error {
		var cmd T
		if err := json.Unmarshal(msg.Body, &cmd); err != nil || getRunID(cmd) == "" {
			observability.AmqpErrorsTotal.Inc()
			slog.WarnContext(msgCtx, "invalid message sent to DLQ",
				"queue", queue, "err", err)
			nackToDLQ(msgCtx, queue, msg)
			return err
		}

		msgCtx = observability.WithRunID(msgCtx, getRunID(cmd))
		var handlerErr error
		if handler != nil {
			handlerErr = handler(msgCtx, cmd)
		}

		retryCount := extractRetryCount(msg.Headers)
		switch DecideCommandDelivery(handlerErr, retryCount, MaxCommandRetries) {
		case DeliveryAck:
			ackMessage(msgCtx, queue, msg)
		case DeliveryRetry:
			retryOrDLQ(msgCtx, r, queue, routingKey, msg, retryCount)
		case DeliveryDLQ:
			observability.AmqpErrorsTotal.Inc()
			slog.ErrorContext(msgCtx, "command sent to DLQ",
				"queue", queue, "retries", retryCount, "err", handlerErr)
			nackToDLQ(msgCtx, queue, msg)
			return handlerErr
		}
		return nil
	})
}

func retryOrDLQ(
	ctx context.Context,
	r *RabbitMQ,
	queue string,
	routingKey string,
	msg amqp.Delivery,
	retryCount int,
) {
	if err := republishWithRetry(ctx, r, routingKey, msg.Body, msg.Headers, retryCount+1); err != nil {
		observability.AmqpErrorsTotal.Inc()
		slog.ErrorContext(ctx, "failed to republish retry",
			"queue", queue, "err", err)
		nackToDLQ(ctx, queue, msg)
		return
	}
	ackMessage(ctx, queue, msg)
}

func ackMessage(ctx context.Context, queue string, msg amqp.Delivery) {
	if err := msg.Ack(false); err != nil {
		observability.AmqpErrorsTotal.Inc()
		slog.ErrorContext(ctx, "failed to acknowledge message",
			"queue", queue, "err", err)
	}
}

func nackToDLQ(ctx context.Context, queue string, msg amqp.Delivery) {
	if err := msg.Nack(false, false); err != nil {
		observability.AmqpErrorsTotal.Inc()
		slog.ErrorContext(ctx, "failed to nack message",
			"queue", queue, "err", err)
	}
}

func extractRetryCount(headers amqp.Table) int {
	if headers == nil {
		return 0
	}
	raw, ok := headers["x-retry-count"]
	if !ok || raw == nil {
		return 0
	}
	switch v := raw.(type) {
	case int:
		return v
	case int32:
		return int(v)
	case int64:
		return int(v)
	default:
		return 0
	}
}

func republishWithRetry(
	ctx context.Context,
	r *RabbitMQ,
	routingKey string,
	body []byte,
	origHeaders amqp.Table,
	nextRetry int,
) error {
	timer := time.NewTimer(CommandRetryDelay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
	}

	headers := amqp.Table{}
	for k, v := range origHeaders {
		headers[k] = v
	}
	headers["x-retry-count"] = int32(nextRetry)
	otel.GetTextMapPropagator().Inject(ctx, observability.AmqpHeaderCarrier(headers))

	r.mu.Lock()
	defer r.mu.Unlock()

	pubCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	return r.publishChannel.PublishWithContext(
		pubCtx,
		ExchangeName,
		routingKey,
		false,
		false,
		amqp.Publishing{
			ContentType:  "application/json",
			DeliveryMode: amqp.Persistent,
			Headers:      headers,
			Body:         body,
		},
	)
}

func (r *RabbitMQ) StartConsuming(ctx context.Context, onStart func(context.Context, StartCommand)) error {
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
			handleStartDelivery(ctx, msg, onStart)
		}
	}
}

func handleStartDelivery(ctx context.Context, msg amqp.Delivery, onStart func(context.Context, StartCommand)) {
	_ = observeAMQPDelivery(ctx, EngineCommandsStartQueue, msg.Headers, func(msgCtx context.Context) error {
		var cmd StartCommand
		if err := json.Unmarshal(msg.Body, &cmd); err != nil || cmd.RunID == "" {
			observability.AmqpErrorsTotal.Inc()
			slog.WarnContext(msgCtx, "invalid start command sent to DLQ", "err", err)
			nackToDLQ(msgCtx, EngineCommandsStartQueue, msg)
			return err
		}

		msgCtx = observability.WithRunID(msgCtx, cmd.RunID)
		slog.InfoContext(msgCtx, "StartCommand received",
			"fishCount", cmd.Batch.FishCount,
			"durationMin", cmd.Simulation.DurationSimulatedMinutes,
		)

		if onStart != nil {
			onStart(msgCtx, cmd)
		}

		ackMessage(msgCtx, EngineCommandsStartQueue, msg)
		return nil
	})
}

// PublishJSON serializa o payload em JSON e publica na exchange principal de forma thread-safe.
func (r *RabbitMQ) PublishJSON(ctx context.Context, routingKey string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("failed to marshal payload for %s: %w", routingKey, err)
	}

	headers := amqp.Table{}
	otel.GetTextMapPropagator().Inject(ctx, observability.AmqpHeaderCarrier(headers))

	r.mu.Lock()
	defer r.mu.Unlock()

	if err := r.publishChannel.PublishWithContext(
		ctx,
		ExchangeName, // exchange
		routingKey,   // routing key
		false,        // mandatory
		false,        // immediate
		amqp.Publishing{
			ContentType:  "application/json",
			DeliveryMode: amqp.Persistent,
			Headers:      headers,
			Body:         body,
		},
	); err != nil {
		observability.AmqpErrorsTotal.Inc()
		return err
	}

	return nil
}
