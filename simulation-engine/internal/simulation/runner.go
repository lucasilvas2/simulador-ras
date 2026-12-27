package simulation

import (
	"context"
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
	OnStarted                func(runID string)
	OnCompleted              func(result RunResult)
}

const maxSpeedMultiplier = 1_000_000

// Run executa o loop determinístico de 1 minuto simulado por tick até concluir ou ser cancelado.
func Run(ctx context.Context, input RunInput) {
	speed := input.SpeedMultiplier
	if speed <= 0 {
		speed = 1
	} else if speed > maxSpeedMultiplier {
		speed = maxSpeedMultiplier
	}

	duration := input.DurationSimulatedMinutes
	if duration <= 0 {
		duration = 1
	}

	tickInterval := time.Second / time.Duration(speed)
	if tickInterval <= 0 {
		tickInterval = time.Nanosecond
	}

	if input.TankVolumeM3 <= 0 {
		log.Printf("[run=%s] Volume do tanque inválido (%.2f m3). Simulação abortada.", input.RunID, input.TankVolumeM3)
		if input.OnCompleted != nil {
			input.OnCompleted(RunResult{
				RunID:                 input.RunID,
				FinalStatus:           "FAILED",
				TotalSimulatedMinutes: 0,
				FinalBiomassKg:        0,
				FailureReason:         "Tank volume must be greater than zero.",
			})
		}
		return
	}

	ticker := time.NewTicker(tickInterval)
	defer ticker.Stop()

	log.Printf("[run=%s] Simulação iniciada (duração=%d min, velocidade=%dx)", input.RunID, duration, speed)
	if input.OnStarted != nil {
		input.OnStarted(input.RunID)
	}

	lastBiomass := CalculateBiomassKg(input.FishCount, input.AvgWeightGrams)

	notifyStopped := func(completedMinutes int) {
		log.Printf("[run=%s] Simulação cancelada no minuto %d", input.RunID, completedMinutes+1)
		if input.OnCompleted != nil {
			input.OnCompleted(RunResult{
				RunID:                 input.RunID,
				FinalStatus:           "STOPPED",
				TotalSimulatedMinutes: completedMinutes,
				FinalBiomassKg:        lastBiomass,
			})
		}
	}

	for minute := 1; minute <= duration; minute++ {
		if ctx.Err() != nil {
			notifyStopped(minute - 1)
			return
		}

		select {
		case <-ctx.Done():
			notifyStopped(minute - 1)
			return
		case <-ticker.C:
			lastBiomass = CalculateBiomassKg(input.FishCount, input.AvgWeightGrams)
			density, err := CalculateDensityKgM3(lastBiomass, input.TankVolumeM3)
			if err != nil {
				log.Printf("[run=%s] Erro no cálculo de densidade: %v", input.RunID, err)
				if input.OnCompleted != nil {
					input.OnCompleted(RunResult{
						RunID:                 input.RunID,
						FinalStatus:           "FAILED",
						TotalSimulatedMinutes: minute - 1,
						FinalBiomassKg:        lastBiomass,
						FailureReason:         err.Error(),
					})
				}
				return
			}
			dailyFeed := CalculateDailyFeedAmountKg(lastBiomass, input.DailyFeedRatePercent)

			if speed <= 10 || minute == 1 || minute == duration || minute%100 == 0 {
				log.Printf("[run=%s] min=%d/%d | biomassa=%.2fkg | densidade=%.2fkg/m3 | ração=%.2fkg/dia",
					input.RunID, minute, duration, lastBiomass, density, dailyFeed)
			}
		}
	}

	log.Printf("[run=%s] Simulação concluída", input.RunID)
	if input.OnCompleted != nil {
		input.OnCompleted(RunResult{
			RunID:                 input.RunID,
			FinalStatus:           "COMPLETED",
			TotalSimulatedMinutes: duration,
			FinalBiomassKg:        lastBiomass,
		})
	}
}
