package observability

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

var (
	// ActiveRuns tracks the number of currently active simulation runs.
	ActiveRuns = promauto.NewGauge(prometheus.GaugeOpts{
		Name: "ras_engine_active_runs",
		Help: "Number of currently active simulation runs in the engine.",
	})

	// TicksTotal tracks the total number of simulated ticks processed.
	TicksTotal = promauto.NewCounter(prometheus.CounterOpts{
		Name: "ras_engine_ticks_total",
		Help: "Total number of simulated ticks processed by the engine.",
	})

	// AlertsTotal tracks the total number of alerts emitted by severity.
	AlertsTotal = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "ras_engine_alerts_total",
		Help: "Total number of alerts emitted by the engine.",
	}, []string{"severity"})

	// AmqpErrorsTotal tracks the total number of RabbitMQ publish/consume errors.
	AmqpErrorsTotal = promauto.NewCounter(prometheus.CounterOpts{
		Name: "ras_engine_amqp_errors_total",
		Help: "Total number of AMQP errors in the engine.",
	})
)

// MetricsHandler returns the HTTP handler for Prometheus metrics.
func MetricsHandler() http.Handler {
	return promhttp.Handler()
}

// StartMetricsServer starts an HTTP server exposing /metrics in a background goroutine.
func StartMetricsServer(addr string) *http.Server {
	mux := http.NewServeMux()
	mux.Handle("/metrics", MetricsHandler())

	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("metrics server stopped with error", "err", err, "addr", addr)
		}
	}()

	return srv
}
