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
	FinalSurvivalPct      float64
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
	ScheduledFaults          []ScheduledFaultInput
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

	state := NewInitialState(input)
	actor := &runActor{
		ctx:         ctx,
		input:       input,
		cmdCh:       cmdCh,
		ticker:      ticker,
		speed:       speed,
		duration:    duration,
		params:      DefaultBiologyParams(),
		state:       state,
		faults:      NewFaultTracker(input.ScheduledFaults),
		lastBiomass: state.BiomassKg,
		minute:      1,
	}
	actor.runLoop()
}

type runActor struct {
	ctx         context.Context
	input       RunInput
	cmdCh       <-chan RunCommand
	ticker      *time.Ticker
	speed       int
	duration    int
	params      BiologyParams
	state       SimulationState
	faults      *FaultTracker
	lastBiomass float64
	paused      bool
	fastForward bool
	minute      int
}

func (a *runActor) runLoop() {
	for a.minute <= a.duration {
		if a.ctx.Err() != nil {
			a.notifyStopped(a.minute - 1)
			return
		}
		if a.paused && !a.waitWhilePaused() {
			return
		}
		if a.fastForward {
			if !a.stepFastForward() {
				return
			}
			continue
		}
		if !a.stepNormal() {
			return
		}
	}

	log.Printf("[run=%s] Simulação concluída", a.input.RunID)
	emitCompleted(a.ctx, a.input, RunResult{
		RunID:                 a.input.RunID,
		FinalStatus:           "COMPLETED",
		TotalSimulatedMinutes: a.duration,
		FinalBiomassKg:        a.lastBiomass,
		FinalSurvivalPct:      a.state.SurvivalPct,
	})
}

func (a *runActor) waitWhilePaused() bool {
	for a.paused {
		select {
		case <-a.ctx.Done():
			a.notifyStopped(a.minute - 1)
			return false
		case cmd := <-a.cmdCh:
			if a.handleCommand(cmd, a.minute-1) {
				a.notifyStopped(a.minute - 1)
				return false
			}
		}
	}
	return true
}

func (a *runActor) stepFastForward() bool {
	select {
	case <-a.ctx.Done():
		a.notifyStopped(a.minute - 1)
		return false
	case cmd := <-a.cmdCh:
		if a.handleCommand(cmd, a.minute-1) {
			a.notifyStopped(a.minute - 1)
			return false
		}
		return true
	default:
	}
	if !a.stepMinute(a.minute) {
		return false
	}
	a.minute++
	return true
}

func (a *runActor) stepNormal() bool {
	select {
	case <-a.ctx.Done():
		a.notifyStopped(a.minute - 1)
		return false
	case cmd := <-a.cmdCh:
		if a.handleCommand(cmd, a.minute-1) {
			a.notifyStopped(a.minute - 1)
			return false
		}
	case <-a.ticker.C:
		if !a.stepMinute(a.minute) {
			return false
		}
		a.minute++
	}
	return true
}

func (a *runActor) notifyStopped(completedMinutes int) {
	log.Printf("[run=%s] Simulação cancelada no minuto %d", a.input.RunID, completedMinutes+1)
	emitCompleted(a.ctx, a.input, RunResult{
		RunID:                 a.input.RunID,
		FinalStatus:           "STOPPED",
		TotalSimulatedMinutes: completedMinutes,
		FinalBiomassKg:        a.lastBiomass,
		FinalSurvivalPct:      a.state.SurvivalPct,
	})
}

func (a *runActor) handleCommand(cmd RunCommand, completedMinutes int) bool {
	if cmd.Kind == "INTERVENE" {
		a.handleIntervention(cmd, completedMinutes)
		return false
	}
	return a.handleControl(cmd, completedMinutes)
}

func (a *runActor) handleIntervention(cmd RunCommand, completedMinutes int) {
	var ev EventAppliedData
	a.state, ev = a.faults.ApplyIntervention(completedMinutes, a.state, cmd)
	ev.RunId = a.input.RunID
	emitEventApplied(a.ctx, a.input, ev)

	var replyErr error
	if ev.Status == "REJECTED" && ev.Reason != nil {
		replyErr = errors.New(*ev.Reason)
	}
	if cmd.ReplyCh != nil {
		cmd.ReplyCh <- replyErr
	}
}

func (a *runActor) handleControl(cmd RunCommand, completedMinutes int) (shouldStop bool) {
	var replyErr error
	status := "APPLIED"
	var reason *string

	switch cmd.Action {
	case "PAUSE":
		a.paused = true
	case "RESUME":
		a.paused = false
	case "SET_SPEED":
		a.speed = clampSpeed(cmd.SpeedMultiplier)
		a.ticker.Reset(tickIntervalFor(a.speed))
	case "FAST_FORWARD":
		a.fastForward = true
		a.paused = false
	case "STOP":
		shouldStop = true
	default:
		status = "REJECTED"
		msg := "unsupported command action"
		reason = &msg
		replyErr = errors.New(msg)
	}

	emitEventApplied(a.ctx, a.input, EventAppliedData{
		RunId:           a.input.RunID,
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

func (a *runActor) stepMinute(minute int) bool {
	var extraFeedKg float64
	var faultEvents []EventAppliedData
	a.state, extraFeedKg, faultEvents = a.faults.AdvanceMinute(minute, a.state)
	for _, ev := range faultEvents {
		ev.RunId = a.input.RunID
		emitEventApplied(a.ctx, a.input, ev)
	}

	a.state = StepMinute(a.state, a.input, a.params, extraFeedKg)
	a.lastBiomass = a.state.BiomassKg
	density, err := CalculateDensityKgM3(a.lastBiomass, a.input.TankVolumeM3)
	if err != nil {
		log.Printf("[run=%s] Erro no cálculo de densidade: %v", a.input.RunID, err)
		emitCompleted(a.ctx, a.input, RunResult{
			RunID:                 a.input.RunID,
			FinalStatus:           "FAILED",
			TotalSimulatedMinutes: minute - 1,
			FinalBiomassKg:        a.lastBiomass,
			FinalSurvivalPct:      a.state.SurvivalPct,
			FailureReason:         err.Error(),
		})
		return false
	}
	dailyFeed := CalculateDailyFeedAmountKg(a.lastBiomass, a.input.DailyFeedRatePercent)

	if a.speed <= 10 || minute == 1 || minute == a.duration || minute%100 == 0 {
		log.Printf("[run=%s] min=%d/%d | biomassa=%.2fkg | densidade=%.2fkg/m3 | ração=%.2fkg/dia",
			a.input.RunID, minute, a.duration, a.lastBiomass, density, dailyFeed)
	}
	return true
}
