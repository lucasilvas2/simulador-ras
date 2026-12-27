package main

import (
	"context"
	"crypto/rand"
	"fmt"
	"log"
	"os"
	"os/signal"
	"simulador-ras/simulation-engine/internal/config"
	"simulador-ras/simulation-engine/internal/messaging"
	"simulador-ras/simulation-engine/internal/simulation"
	"sync"
	"syscall"
	"time"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg := config.Load()
	mq, err := messaging.Connect(cfg.RabbitMQURL)
	if err != nil {
		log.Fatalf("Error connecting to RabbitMQ: %v", err)
	}

	defer mq.Close()
	if err := mq.SetupTopology(); err != nil {
		log.Fatalf("Error setting up RabbitMQ topology: %v", err)
	}

	log.Println("Conectado ao RabbitMQ. Pressione Ctrl+C para sair.")

	var wg sync.WaitGroup

	err = mq.StartConsuming(ctx, func(cmd messaging.StartCommand) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			simulation.Run(ctx, simulation.RunInput{
				RunID:                    cmd.RunID,
				FishCount:                cmd.Batch.FishCount,
				AvgWeightGrams:           cmd.Batch.InitialAvgWeightGrams,
				TankVolumeM3:             cmd.Tank.VolumeM3,
				DailyFeedRatePercent:     cmd.Batch.DailyFeedRatePercent,
				DurationSimulatedMinutes: cmd.Simulation.DurationSimulatedMinutes,
				SpeedMultiplier:          cmd.Simulation.InitialSpeedMultiplier,
				OnStarted: func(runID string) {
					event := messaging.EventApplied{
						EventID:         newEventID(),
						RunID:           runID,
						OccurredAt:      time.Now().UTC().Format(time.RFC3339),
						SchemaVersion:   "1.0",
						SimulatedMinute: 0,
						Kind:            "RUN_STARTED",
						Status:          "APPLIED",
					}
					pubCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
					defer cancel()
					if pubErr := mq.PublishJSON(pubCtx, "simulation.event.applied", event); pubErr != nil {
						log.Printf("[run=%s] Erro ao publicar RUN_STARTED: %v", runID, pubErr)
					}
				},
				OnCompleted: func(res simulation.RunResult) {
					var failureReason *string
					if res.FailureReason != "" {
						failureReason = &res.FailureReason
					}
					event := messaging.RunCompleted{
						EventID:               newEventID(),
						RunID:                 res.RunID,
						OccurredAt:            time.Now().UTC().Format(time.RFC3339),
						SchemaVersion:         "1.0",
						FinalStatus:           res.FinalStatus,
						TotalSimulatedMinutes: res.TotalSimulatedMinutes,
						SummaryMetrics: messaging.SummaryMetrics{
							FinalBiomassKg:   res.FinalBiomassKg,
							FinalSurvivalPct: 100.0,
						},
						FailureReason: failureReason,
					}
					// Usa context.Background() com timeout curto caso ctx já tenha sido cancelado por Ctrl+C.
					pubCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
					defer cancel()
					if pubErr := mq.PublishJSON(pubCtx, "simulation.run.completed", event); pubErr != nil {
						log.Printf("[run=%s] Erro ao publicar run.completed: %v", res.RunID, pubErr)
					}
				},
			})
		}()
	})
	if err != nil {
		log.Fatalf("Error starting to consume messages: %v", err)
	}

	log.Println("Aguardando simulações ativas finalizarem...")
	wg.Wait()
	log.Println("Encerrando a aplicação...")
}

func newEventID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}
