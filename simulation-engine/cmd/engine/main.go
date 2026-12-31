package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"simulador-ras/simulation-engine/internal/config"
	"simulador-ras/simulation-engine/internal/messaging"
	"simulador-ras/simulation-engine/internal/resilience"
	"simulador-ras/simulation-engine/internal/simulation"
	"slices"
	"syscall"
	"time"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg := config.Load()
	if err := config.ValidateProduction(); err != nil {
		log.Fatalf("Invalid production configuration: %v", err)
	}

	dedup := resilience.NewRedisAlertDeduplicatorWithPassword(
		cfg.RedisAddr,
		cfg.RedisPassword,
		time.Duration(cfg.AlertDedupTTLSeconds)*time.Second,
	)
	defer func() {
		if err := dedup.Close(); err != nil {
			log.Printf("Erro ao fechar Redis deduplicator: %v", err)
		}
	}()

	mq, err := messaging.Connect(cfg.RabbitMQURL)
	if err != nil {
		log.Fatalf("Error connecting to RabbitMQ: %v", err)
	}
	defer func() {
		if err := mq.Close(); err != nil {
			log.Printf("Erro ao fechar conexão RabbitMQ: %v", err)
		}
	}()

	if err := mq.SetupTopology(); err != nil {
		log.Fatalf("Error setting up RabbitMQ topology: %v", err)
	}

	mgr := simulation.NewRunManager()
	sink := messaging.NewEventSink(mq)

	log.Println("Conectado ao RabbitMQ. Aguardando comandos (Ctrl+C para sair).")

	err = mq.StartConsumingCommands(
		ctx,
		func(cmd messaging.StartCommand) {
			input := mapStartCommand(cmd, sink, dedup)
			if startErr := mgr.Start(ctx, input); startErr != nil {
				log.Printf("[run=%s] Erro ao iniciar simulação: %v", cmd.RunID, startErr)
			}
		},
		func(cmd messaging.ControlCommand) error {
			return mgr.Dispatch(ctx, cmd.RunID, simulation.RunCommand{
				Kind:            "CONTROL",
				Action:          cmd.Action,
				SpeedMultiplier: cmd.SpeedMultiplier,
			})
		},
		func(cmd messaging.InterveneCommand) error {
			return mgr.Dispatch(ctx, cmd.RunID, simulation.RunCommand{
				Kind:          "INTERVENE",
				Action:        cmd.Action,
				EventType:     cmd.EventType,
				TargetEventID: cmd.TargetEventID,
				Params:        cmd.Params,
			})
		},
	)
	if err != nil {
		log.Fatalf("Error consuming commands: %v", err)
	}

	log.Println("Aguardando simulações ativas finalizarem...")
	mgr.Wait()
	log.Println("Encerrando a aplicação...")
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
