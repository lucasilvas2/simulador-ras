package observability

import (
	"context"
	"log/slog"
	"os"

	"go.opentelemetry.io/otel/trace"
)

type runIDContextKey struct{}

// WithRunID returns a copy of ctx carrying the given runID.
func WithRunID(ctx context.Context, runID string) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if runID == "" {
		return ctx
	}
	return context.WithValue(ctx, runIDContextKey{}, runID)
}

// RunIDFromContext extracts the runID stored in ctx, or returns "" if absent.
func RunIDFromContext(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	if runID, ok := ctx.Value(runIDContextKey{}).(string); ok {
		return runID
	}
	return ""
}

// ContextHandler wraps a slog.Handler and automatically attaches runId, traceId, and spanId from ctx.
type ContextHandler struct {
	next slog.Handler
}

// NewContextHandler creates a ContextHandler delegating to next.
func NewContextHandler(next slog.Handler) *ContextHandler {
	return &ContextHandler{next: next}
}

func (h *ContextHandler) Enabled(ctx context.Context, level slog.Level) bool {
	return h.next.Enabled(ctx, level)
}

func (h *ContextHandler) Handle(ctx context.Context, r slog.Record) error {
	if runID := RunIDFromContext(ctx); runID != "" {
		r.AddAttrs(slog.String("runId", runID))
	}
	if ctx != nil {
		sc := trace.SpanContextFromContext(ctx)
		if sc.HasTraceID() {
			r.AddAttrs(slog.String("traceId", sc.TraceID().String()))
		}
		if sc.HasSpanID() {
			r.AddAttrs(slog.String("spanId", sc.SpanID().String()))
		}
	}
	return h.next.Handle(ctx, r)
}

func (h *ContextHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &ContextHandler{next: h.next.WithAttrs(attrs)}
}

func (h *ContextHandler) WithGroup(name string) slog.Handler {
	return &ContextHandler{next: h.next.WithGroup(name)}
}

// SetupLogger configures slog with a JSON handler writing to stdout and sets it as the default logger.
func SetupLogger() *slog.Logger {
	base := slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	})
	logger := slog.New(NewContextHandler(base))
	slog.SetDefault(logger)
	return logger
}

// Logger returns the default logger enriched with runId, traceId, and spanId extracted from ctx.
func Logger(ctx context.Context) *slog.Logger {
	return LoggerWithContext(slog.Default(), ctx, RunIDFromContext(ctx))
}

// LogWithContext returns a logger enriched with runId, traceId, and spanId when available in ctx.
func LogWithContext(ctx context.Context, runID string) *slog.Logger {
	if runID != "" {
		ctx = WithRunID(ctx, runID)
	}
	return Logger(ctx)
}

// LoggerWithContext enriches the provided base logger with runId, traceId, and spanId from ctx.
func LoggerWithContext(base *slog.Logger, ctx context.Context, runID string) *slog.Logger {
	if base == nil {
		base = slog.Default()
	}
	if runID == "" {
		runID = RunIDFromContext(ctx)
	}

	attrs := make([]any, 0, 3)
	if runID != "" {
		attrs = append(attrs, slog.String("runId", runID))
	}
	if ctx != nil {
		sc := trace.SpanContextFromContext(ctx)
		if sc.HasTraceID() {
			attrs = append(attrs, slog.String("traceId", sc.TraceID().String()))
		}
		if sc.HasSpanID() {
			attrs = append(attrs, slog.String("spanId", sc.SpanID().String()))
		}
	}

	if len(attrs) == 0 {
		return base
	}
	return base.With(attrs...)
}
