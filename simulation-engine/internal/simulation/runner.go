package simulation

import (
	"context"
	"errors"
	"log"
	"time"
)

// RunResult consolida o resultado final de uma simulação para notificação externa.
type RunResult struct {
	RunID                 string
	FinalStatus           string // COMPLETED, STOPPED ou FAILED
	TotalSimulatedMinutes int
	FinalBiomassKg        float64
	FailureReason         string
}

// RunInput concentra os parâmetros mínimos para executar uma simulação em ticks.
type RunInput struct {
	RunID                    string
	FishCount                int
	AvgWeightGrams           float64
	TankVolumeM3             float64
	DailyFeedRatePercent     float64
	DurationSimulatedMinutes int
	SpeedMultiplier          int
	Sink                     EventSink
	OnStarted                func(runID string)
	OnCompleted              func(result RunResult)
	TotalSystemVolumeM3      float64
	AerationCapacity         float64
	RecirculationFlowM3h     float64
	FreshWaterFlowM3h        float64
	WaterTempCelsius         float64
	PH                       float64
	AlkalinityMgLCaCO3       float64
	FeedMealsPerDay          int
	ProteinPercent           float64
}

const maxSpeedMultiplier = 1_000_000

func clampSpeed(speed int) int {
	if speed <= 0 {
		return 1
	}
	if speed > maxSpeedMultiplier {
		return maxSpeedMultiplier
	}
	return speed
}

func tickIntervalFor(speed int) time.Duration {
	tickInterval := time.Second / time.Duration(speed)
	if tickInterval <= 0 {
		return time.Nanosecond
	}
	return tickInterval
}

func emitEventApplied(ctx context.Context, input RunInput, data EventAppliedData) {
	if input.Sink == nil {
		return
	}
	_ = input.Sink.PublishEventApplied(context.WithoutCancel(ctx), data)
}

func emitCompleted(ctx context.Context, input RunInput, result RunResult) {
	if input.OnCompleted != nil {
		input.OnCompleted(result)
	}
	if input.Sink != nil {
		_ = input.Sink.PublishRunCompleted(context.WithoutCancel(ctx), result)
	}
}

// Run executa o loop determinístico de 1 minuto simulado por tick até concluir ou ser cancelado.
func Run(ctx context.Context, input RunInput) {
	RunWithCommands(ctx, input, nil)
}

// RunWithCommands executa o ator de simulação suportando comandos de controle em tempo real.
func RunWithCommands(ctx context.Context, input RunInput, cmdCh <-chan RunCommand) {
	speed := clampSpeed(input.SpeedMultiplier)

	duration := input.DurationSimulatedMinutes
	if duration <= 0 {
		duration = 1
	}

	if input.TankVolumeM3 <= 0 {
		log.Printf("[run=%s] Volume do tanque inválido (%.2f m3). Simulação abortada.", input.RunID, input.TankVolumeM3)
		emitCompleted(ctx, input, RunResult{
			RunID:                 input.RunID,
			FinalStatus:           "FAILED",
			TotalSimulatedMinutes: 0,
			FinalBiomassKg:        0,
			FailureReason:         "Tank volume must be greater than zero.",
		})
		return
	}

	ticker := time.NewTicker(tickIntervalFor(speed))
	defer ticker.Stop()

	log.Printf("[run=%s] Simulação iniciada (duração=%d min, velocidade=%dx)", input.RunID, duration, speed)
	if input.OnStarted != nil {
		input.OnStarted(input.RunID)
	}
	emitEventApplied(ctx, input, EventAppliedData{
		RunId:           input.RunID,
		SimulateMinutes: 0,
		Kind:            "RUN_STARTED",
		Action:          "START",
		Status:          "APPLIED",
	})

	lastBiomass := CalculateBiomassKg(input.FishCount, input.AvgWeightGrams)
	paused := false
	fastForward := false

	notifyStopped := func(completedMinutes int) {
		log.Printf("[run=%s] Simulação cancelada no minuto %d", input.RunID, completedMinutes+1)
		emitCompleted(ctx, input, RunResult{
			RunID:                 input.RunID,
			FinalStatus:           "STOPPED",
			TotalSimulatedMinutes: completedMinutes,
			FinalBiomassKg:        lastBiomass,
		})
	}

	handleCommand := func(cmd RunCommand, completedMinutes int) (shouldStop bool) {
		var replyErr error
		status := "APPLIED"
		var reason *string

		switch cmd.Action {
		case "PAUSE":
			paused = true
		case "RESUME":
			paused = false
		case "SET_SPEED":
			speed = clampSpeed(cmd.SpeedMultiplier)
			ticker.Reset(tickIntervalFor(speed))
		case "FAST_FORWARD":
			fastForward = true
			paused = false
		case "STOP":
			shouldStop = true
		default:
			status = "REJECTED"
			msg := "unsupported command action"
			reason = &msg
			replyErr = errors.New(msg)
		}

		emitEventApplied(ctx, input, EventAppliedData{
			RunId:           input.RunID,
			SimulateMinutes: completedMinutes,
			Kind:            cmd.Kind,
			Action:          cmd.Action,
			TargetEventID:   cmd.TargetEventID,
			Status:          status,
			Reason:          reason,
		})
		if cmd.ReplyCh != nil {
			cmd.ReplyCh <- replyErr
		}
		return shouldStop
	}

	stepMinute := func(minute int) bool {
		lastBiomass = CalculateBiomassKg(input.FishCount, input.AvgWeightGrams)
		density, err := CalculateDensityKgM3(lastBiomass, input.TankVolumeM3)
		if err != nil {
			log.Printf("[run=%s] Erro no cálculo de densidade: %v", input.RunID, err)
			emitCompleted(ctx, input, RunResult{
				RunID:                 input.RunID,
				FinalStatus:           "FAILED",
				TotalSimulatedMinutes: minute - 1,
				FinalBiomassKg:        lastBiomass,
				FailureReason:         err.Error(),
			})
			return false
		}
		dailyFeed := CalculateDailyFeedAmountKg(lastBiomass, input.DailyFeedRatePercent)

		if speed <= 10 || minute == 1 || minute == duration || minute%100 == 0 {
			log.Printf("[run=%s] min=%d/%d | biomassa=%.2fkg | densidade=%.2fkg/m3 | ração=%.2fkg/dia",
				input.RunID, minute, duration, lastBiomass, density, dailyFeed)
		}
		return true
	}

	minute := 1
	for minute <= duration {
		if ctx.Err() != nil {
			notifyStopped(minute - 1)
			return
		}

		for paused {
			select {
			case <-ctx.Done():
				notifyStopped(minute - 1)
				return
			case cmd := <-cmdCh:
				if handleCommand(cmd, minute-1) {
					notifyStopped(minute - 1)
					return
				}
			}
		}

		if fastForward {
			select {
			case <-ctx.Done():
				notifyStopped(minute - 1)
				return
			case cmd := <-cmdCh:
				if handleCommand(cmd, minute-1) {
					notifyStopped(minute - 1)
					return
				}
				continue
			default:
			}
			if !stepMinute(minute) {
				return
			}
			minute++
			continue
		}

		select {
		case <-ctx.Done():
			notifyStopped(minute - 1)
			return
		case cmd := <-cmdCh:
			if handleCommand(cmd, minute-1) {
				notifyStopped(minute - 1)
				return
			}
		case <-ticker.C:
			if !stepMinute(minute) {
				return
			}
			minute++
		}
	}

	log.Printf("[run=%s] Simulação concluída", input.RunID)
	emitCompleted(ctx, input, RunResult{
		RunID:                 input.RunID,
		FinalStatus:           "COMPLETED",
		TotalSimulatedMinutes: duration,
		FinalBiomassKg:        lastBiomass,
	})
}
