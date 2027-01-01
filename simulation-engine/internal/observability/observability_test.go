package observability

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	amqp "github.com/rabbitmq/amqp091-go"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/trace"
)

func TestAmqpHeaderCarrier_InjectAndExtract(t *testing.T) {
	traceID, err := trace.TraceIDFromHex("4bf92f3577b34da6a3ce929d0e0e4736")
	if err != nil {
		t.Fatalf("invalid traceID hex: %v", err)
	}
	spanID, err := trace.SpanIDFromHex("00f067aa0ba902b7")
	if err != nil {
		t.Fatalf("invalid spanID hex: %v", err)
	}

	sc := trace.NewSpanContext(trace.SpanContextConfig{
		TraceID:    traceID,
		SpanID:     spanID,
		TraceFlags: trace.FlagsSampled,
		Remote:     false,
	})
	srcCtx := trace.ContextWithSpanContext(context.Background(), sc)

	prop := propagation.TraceContext{}
	headers := amqp.Table{}
	prop.Inject(srcCtx, AmqpHeaderCarrier(headers))

	if headers["traceparent"] == nil {
		t.Fatalf("expected traceparent header to be injected")
	}

	// Simulate RabbitMQ delivering header values as []byte as well as string.
	carrier := AmqpHeaderCarrier(amqp.Table{
		"traceparent": []byte(headers["traceparent"].(string)),
	})
	if !slices.Contains(carrier.Keys(), "traceparent") {
		t.Fatalf("expected Keys() to contain traceparent, got %v", carrier.Keys())
	}

	dstCtx := prop.Extract(context.Background(), carrier)
	extracted := trace.SpanContextFromContext(dstCtx)
	if extracted.TraceID() != traceID {
		t.Fatalf("got TraceID=%s, want %s", extracted.TraceID(), traceID)
	}
	if extracted.SpanID() != spanID {
		t.Fatalf("got SpanID=%s, want %s", extracted.SpanID(), spanID)
	}
}

func TestAmqpHeaderCarrier_NilTable(t *testing.T) {
	var nilCarrier AmqpHeaderCarrier
	if got := nilCarrier.Get("traceparent"); got != "" {
		t.Fatalf("expected empty string from nil carrier, got %q", got)
	}
	nilCarrier.Set("k", "v")
	if keys := nilCarrier.Keys(); keys != nil {
		t.Fatalf("expected nil keys from nil carrier, got %v", keys)
	}
}

func TestLogWithContext_IncludesTraceAndRunID(t *testing.T) {
	traceID, err := trace.TraceIDFromHex("4bf92f3577b34da6a3ce929d0e0e4736")
	if err != nil {
		t.Fatalf("invalid traceID hex: %v", err)
	}
	spanID, err := trace.SpanIDFromHex("00f067aa0ba902b7")
	if err != nil {
		t.Fatalf("invalid spanID hex: %v", err)
	}

	sc := trace.NewSpanContext(trace.SpanContextConfig{
		TraceID:    traceID,
		SpanID:     spanID,
		TraceFlags: trace.FlagsSampled,
	})
	ctx := trace.ContextWithSpanContext(context.Background(), sc)

	var buf bytes.Buffer
	prevDefault := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() {
		slog.SetDefault(prevDefault)
	})

	LogWithContext(ctx, "run-123").Info("tick processed")

	var record map[string]any
	if err := json.Unmarshal(buf.Bytes(), &record); err != nil {
		t.Fatalf("expected valid JSON log line, got %q: %v", buf.String(), err)
	}

	if record["traceId"] != traceID.String() {
		t.Fatalf("got traceId=%v, want %s", record["traceId"], traceID.String())
	}
	if record["spanId"] != spanID.String() {
		t.Fatalf("got spanId=%v, want %s", record["spanId"], spanID.String())
	}
	if record["runId"] != "run-123" {
		t.Fatalf("got runId=%v, want run-123", record["runId"])
	}
	if record["msg"] != "tick processed" {
		t.Fatalf("got msg=%v, want 'tick processed'", record["msg"])
	}
}

func TestWithRunID_LoggerIncludesRunAndTraceIDs(t *testing.T) {
	traceID, err := trace.TraceIDFromHex("4bf92f3577b34da6a3ce929d0e0e4736")
	if err != nil {
		t.Fatalf("invalid traceID hex: %v", err)
	}
	spanID, err := trace.SpanIDFromHex("00f067aa0ba902b7")
	if err != nil {
		t.Fatalf("invalid spanID hex: %v", err)
	}

	sc := trace.NewSpanContext(trace.SpanContextConfig{
		TraceID:    traceID,
		SpanID:     spanID,
		TraceFlags: trace.FlagsSampled,
	})
	ctx := trace.ContextWithSpanContext(context.Background(), sc)
	ctx = WithRunID(ctx, "run-456")

	if got := RunIDFromContext(ctx); got != "run-456" {
		t.Fatalf("got RunIDFromContext=%q, want %q", got, "run-456")
	}

	var buf bytes.Buffer
	prevDefault := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() {
		slog.SetDefault(prevDefault)
	})

	Logger(ctx).Info("command handled")

	var record map[string]any
	if err := json.Unmarshal(buf.Bytes(), &record); err != nil {
		t.Fatalf("expected valid JSON log line, got %q: %v", buf.String(), err)
	}

	if record["traceId"] != traceID.String() {
		t.Fatalf("got traceId=%v, want %s", record["traceId"], traceID.String())
	}
	if record["spanId"] != spanID.String() {
		t.Fatalf("got spanId=%v, want %s", record["spanId"], spanID.String())
	}
	if record["runId"] != "run-456" {
		t.Fatalf("got runId=%v, want run-456", record["runId"])
	}
	if record["msg"] != "command handled" {
		t.Fatalf("got msg=%v, want 'command handled'", record["msg"])
	}
}

func TestMetricsHandler_ExposesEngineMetrics(t *testing.T) {
	ActiveRuns.Set(2)
	TicksTotal.Inc()
	AlertsTotal.WithLabelValues("WARNING").Inc()
	AmqpErrorsTotal.Inc()

	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	rec := httptest.NewRecorder()
	MetricsHandler().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("got status=%d, want 200", rec.Code)
	}

	body := rec.Body.String()
	expectedMetrics := []string{
		"ras_engine_active_runs",
		"ras_engine_ticks_total",
		"ras_engine_alerts_total",
		"ras_engine_amqp_errors_total",
	}
	for _, metric := range expectedMetrics {
		if !strings.Contains(body, metric) {
			t.Fatalf("expected /metrics output to contain %q", metric)
		}
	}
}

func TestInitTracer_NoopFallback(t *testing.T) {
	ctx := context.Background()
	shutdown, err := InitTracer(ctx, "")
	if err != nil {
		t.Fatalf("expected nil error for empty otlpEndpoint, got %v", err)
	}
	if shutdown == nil {
		t.Fatalf("expected non-nil shutdown func")
	}
	if err := shutdown(ctx); err != nil {
		t.Fatalf("expected nil error on shutdown, got %v", err)
	}
}

func TestContextHandler_InjectsRunAndTraceFieldsAutomatically(t *testing.T) {
	var buf bytes.Buffer
	handler := NewContextHandler(slog.NewJSONHandler(&buf, &slog.HandlerOptions{Level: slog.LevelInfo}))
	logger := slog.New(handler)

	traceID := trace.TraceID{1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16}
	spanID := trace.SpanID{1, 2, 3, 4, 5, 6, 7, 8}
	sc := trace.NewSpanContext(trace.SpanContextConfig{
		TraceID:    traceID,
		SpanID:     spanID,
		TraceFlags: trace.FlagsSampled,
	})
	ctx := trace.ContextWithSpanContext(context.Background(), sc)
	ctx = WithRunID(ctx, "run-789")

	logger.InfoContext(ctx, "auto enriched log")

	var record map[string]any
	if err := json.Unmarshal(buf.Bytes(), &record); err != nil {
		t.Fatalf("expected valid JSON log line, got %q: %v", buf.String(), err)
	}
	if record["runId"] != "run-789" {
		t.Fatalf("got runId=%v, want run-789", record["runId"])
	}
	if record["traceId"] != traceID.String() {
		t.Fatalf("got traceId=%v, want %s", record["traceId"], traceID.String())
	}
	if record["spanId"] != spanID.String() {
		t.Fatalf("got spanId=%v, want %s", record["spanId"], spanID.String())
	}
}
