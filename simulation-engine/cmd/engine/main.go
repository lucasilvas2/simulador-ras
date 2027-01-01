package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"simulador-ras/simulation-engine/internal/config"
	"simulador-ras/simulation-engine/internal/messaging"
	"simulador-ras/simulation-engine/internal/observability"
	"simulador-ras/simulation-engine/internal/resilience"
	"simulador-ras/simulation-engine/internal/simulation"
	"slices"
	"syscall"
	"time"
)

func main() {
	observability.SetupLogger()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg := config.Load()
	if err := config.ValidateProduction(); err != nil {
		slog.Error("invalid production configuration", "err", err)
		os.Exit(1)
	}

	shutdownTracer, err := observability.InitTracer(ctx, cfg.OtelEndpoint)
	if err != nil {
		slog.Warn("failed to initialize tracer, continuing without tracing", "err", err)
	} else {
		defer func() {
			shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if shutdownErr := shutdownTracer(shutdownCtx); shutdownErr != nil {
				slog.Error("failed to shutdown tracer", "err", shutdownErr)
			}
		}()
	}

	metricsSrv := observability.StartMetricsServer(cfg.MetricsAddr)
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		if shutdownErr := metricsSrv.Shutdown(shutdownCtx); shutdownErr != nil {
			slog.Error("failed to shutdown metrics server", "err", shutdownErr)
		}
	}()

	dedup := resilience.NewRedisAlertDeduplicatorWithPassword(
		cfg.RedisAddr,
		cfg.RedisPassword,
		time.Duration(cfg.AlertDedupTTLSeconds)*time.Second,
	)
	defer func() {
		if err := dedup.Close(); err != nil {
			slog.Error("failed to close Redis deduplicator", "err", err)
		}
	}()

	mq, err := messaging.Connect(cfg.RabbitMQURL)
	if err != nil {
		slog.Error("failed to connect to RabbitMQ", "err", err)
		os.Exit(1)
	}
	defer func() {
		if err := mq.Close(); err != nil {
			slog.Error("failed to close RabbitMQ connection", "err", err)
		}
	}()

	if err := mq.SetupTopology(); err != nil {
		slog.Error("failed to set up RabbitMQ topology", "err", err)
		os.Exit(1)
	}

	mgr := simulation.NewRunManager()
	sink := &observableEventSink{next: messaging.NewEventSink(mq)}

	slog.Info("connected to RabbitMQ, waiting for commands", "metricsAddr", cfg.MetricsAddr)

	err = mq.StartConsumingCommands(
		ctx,
		func(msgCtx context.Context, cmd messaging.StartCommand) {
			input := mapStartCommand(cmd, sink, dedup)
			if startErr := mgr.Start(msgCtx, input); startErr != nil {
				observability.LogWithContext(msgCtx, cmd.RunID).Error("failed to start simulation", "err", startErr)
				return
			}
			observability.ActiveRuns.Inc()
		},
		func(msgCtx context.Context, cmd messaging.ControlCommand) error {
			return mgr.Dispatch(msgCtx, cmd.RunID, simulation.RunCommand{
				Kind:            "CONTROL",
				Action:          cmd.Action,
				SpeedMultiplier: cmd.SpeedMultiplier,
			})
		},
		func(msgCtx context.Context, cmd messaging.InterveneCommand) error {
			return mgr.Dispatch(msgCtx, cmd.RunID, simulation.RunCommand{
				Kind:          "INTERVENE",
				Action:        cmd.Action,
				EventType:     cmd.EventType,
				TargetEventID: cmd.TargetEventID,
				Params:        cmd.Params,
			})
		},
	)
	if err != nil {
		slog.Error("error consuming commands", "err", err)
		os.Exit(1)
	}

	slog.Info("waiting for active simulations to finish")
	mgr.Wait()
	slog.Info("shutting down application")
}

type observableEventSink struct {
	next simulation.EventSink
}

func (s *observableEventSink) PublishEventApplied(ctx context.Context, data simulation.EventAppliedData) error {
	return s.next.PublishEventApplied(ctx, data)
}

func (s *observableEventSink) PublishTelemetryBatch(ctx context.Context, batch simulation.TelemetryBatchData) error {
	observability.TicksTotal.Add(float64(len(batch.Points)))
	return s.next.PublishTelemetryBatch(ctx, batch)
}

func (s *observableEventSink) PublishAlert(ctx context.Context, alert simulation.AlertData) error {
	observability.AlertsTotal.WithLabelValues(alert.Severity).Inc()
	return s.next.PublishAlert(ctx, alert)
}

func (s *observableEventSink) PublishRunCompleted(ctx context.Context, result simulation.RunResult) error {
	observability.ActiveRuns.Dec()
	observability.LogWithContext(ctx, result.RunID).Info("simulation run completed",
		"finalStatus", result.FinalStatus,
		"totalSimulatedMinutes", result.TotalSimulatedMinutes,
	)
	return s.next.PublishRunCompleted(ctx, result)
}

func mapStartCommand(
	cmd messaging.StartCommand,
	sink simulation.EventSink,
	dedup simulation.AlertDeduplicator,
) simulation.RunInput {
	faults := make([]simulation.ScheduledFaultInput, 0, len(cmd.ScheduledFaults))
	for _, f := range cmd.ScheduledFaults {
		faults = append(faults, simulation.ScheduledFaultInput{
			FaultEventID:    f.FaultEventID,
			Type:            f.Type,
			StartMinute:     f.StartMinute,
			DurationMinutes: f.DurationMinutes,
			Params:          f.Params,
		})
	}

	return simulation.RunInput{
		RunID:                    cmd.RunID,
		FishCount:                cmd.Batch.FishCount,
		AvgWeightGrams:           cmd.Batch.InitialAvgWeightGrams,
		TankVolumeM3:             cmd.Tank.VolumeM3,
		TotalSystemVolumeM3:      cmd.Tank.TotalSystemVolumeM3,
		AerationCapacity:         cmd.Tank.AerationCapacity,
		RecirculationFlowM3h:     cmd.Tank.RecirculationFlowM3h,
		FreshWaterFlowM3h:        cmd.Tank.FreshWaterFlowM3h,
		WaterTempCelsius:         cmd.Batch.WaterTempCelsius,
		PH:                       cmd.Batch.PH,
		AlkalinityMgLCaCO3:       cmd.Batch.AlkalinityMgLCaCO3,
		DailyFeedRatePercent:     cmd.Batch.DailyFeedRatePercent,
		FeedMealsPerDay:          cmd.Batch.FeedMealsPerDay,
		MealMinutesOfDay:         slices.Clone(cmd.Batch.MealMinutesOfDay),
		ProteinPercent:           cmd.Batch.ProteinPercent,
		DurationSimulatedMinutes: cmd.Simulation.DurationSimulatedMinutes,
		SpeedMultiplier:          cmd.Simulation.InitialSpeedMultiplier,
		ScheduledFaults:          faults,
		Sink:                     sink,
		Deduplicator:             dedup,
	}
}
