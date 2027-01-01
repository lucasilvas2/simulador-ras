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
	FinalFcr              float64
	MinOdMgL              float64
	MaxNh3MgL             float64
	MaxCo2MgL             float64
	MaxNo2MgL             float64
	TotalAlertsCount      int
	CriticalAlertsCount   int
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
	Deduplicator             AlertDeduplicator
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
	MealMinutesOfDay         []int
	ProteinPercent           float64
	ScheduledFaults          []ScheduledFaultInput
}

const (
	maxSpeedMultiplier = 1_000_000
	baseTicksPerSecond = 10
	minTickerInterval  = 10 * time.Millisecond
)

func clampSpeed(speed int) int {
	if speed <= 0 {
		return 1
	}
	if speed > maxSpeedMultiplier {
		return maxSpeedMultiplier
	}
	return speed
}

func tickScheduleFor(speed int) (time.Duration, int) {
	totalTicksPerSec := clampSpeed(speed) * baseTicksPerSecond
	if totalTicksPerSec <= 100 {
		return time.Second / time.Duration(totalTicksPerSec), 1
	}
	ticksPerPulse := totalTicksPerSec / 100
	if ticksPerPulse < 1 {
		ticksPerPulse = 1
	}
	return minTickerInterval, ticksPerPulse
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

	interval, _ := tickScheduleFor(speed)
	ticker := time.NewTicker(interval)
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
		alerts:      NewAlertEvaluator(),
		mealMinutes: ResolveMealMinutes(input.FeedMealsPerDay, input.MealMinutesOfDay),
		lastBiomass: state.BiomassKg,
		minOdMgL:    state.OdMgL,
		maxNh3MgL:   state.Nh3MgL,
		maxCo2MgL:   state.Co2MgL,
		maxNo2MgL:   state.No2MgL,
		minute:      1,
	}
	actor.runLoop()
}

type runActor struct {
	ctx                 context.Context
	input               RunInput
	cmdCh               <-chan RunCommand
	ticker              *time.Ticker
	speed               int
	duration            int
	params              BiologyParams
	state               SimulationState
	faults              *FaultTracker
	alerts              *AlertEvaluator
	lastBiomass         float64
	minOdMgL            float64
	maxNh3MgL           float64
	maxCo2MgL           float64
	maxNo2MgL           float64
	totalAlertsCount    int
	criticalAlertsCount int
	telemetryBuffer     []TelemetryPointData
	batchStartedAt      time.Time
	paused              bool
	fastForward         bool
	minute              int
	mealMinutes         []int
	cancelNextMeal      bool
}

const (
	normalBatchSize      = 10
	fastForwardBatchSize = 60
	batchMaxWait         = 500 * time.Millisecond
)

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
	a.completeRun("COMPLETED", a.duration, "")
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
		_, ticksPerPulse := tickScheduleFor(a.speed)
		for i := 0; i < ticksPerPulse && a.minute <= a.duration; i++ {
			if !a.stepMinute(a.minute) {
				return false
			}
			a.minute++
		}
	}
	return true
}

func (a *runActor) notifyStopped(completedMinutes int) {
	log.Printf("[run=%s] Simulação cancelada no minuto %d", a.input.RunID, completedMinutes+1)
	a.completeRun("STOPPED", completedMinutes, "")
}

func (a *runActor) handleCommand(cmd RunCommand, completedMinutes int) bool {
	if cmd.Kind == "INTERVENE" {
		a.handleIntervention(cmd, completedMinutes)
		return false
	}
	return a.handleControl(cmd, completedMinutes)
}

func (a *runActor) handleIntervention(cmd RunCommand, completedMinutes int) {
	if cmd.Action == "CANCEL_NEXT_MEAL" {
		a.handleCancelNextMeal(cmd, completedMinutes)
		return
	}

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

func (a *runActor) handleCancelNextMeal(cmd RunCommand, completedMinutes int) {
	if cmd.EventType != "MEAL_FEED" {
		a.rejectCancelNextMeal(cmd, completedMinutes, "invalid eventType for CANCEL_NEXT_MEAL")
		return
	}
	if a.cancelNextMeal {
		a.rejectCancelNextMeal(cmd, completedMinutes, "NEXT_MEAL_ALREADY_CANCELLED")
		return
	}

	nextMin, mod, ok := NextScheduledMeal(a.minute, a.duration, a.mealMinutes)
	if !ok {
		a.rejectCancelNextMeal(cmd, completedMinutes, "NO_UPCOMING_MEAL_BEFORE_END")
		return
	}

	a.cancelNextMeal = true
	emitEventApplied(a.ctx, a.input, EventAppliedData{
		RunId:           a.input.RunID,
		SimulateMinutes: completedMinutes,
		Kind:            "INTERVENTION",
		Action:          "CANCEL_NEXT_MEAL",
		TargetEventID:   cmd.TargetEventID,
		Status:          "APPLIED",
		Details: map[string]any{
			"nextMealSimulatedMinute": nextMin,
			"nextMealMinuteOfDay":     mod,
		},
	})
	if cmd.ReplyCh != nil {
		cmd.ReplyCh <- nil
	}
}

func (a *runActor) rejectCancelNextMeal(cmd RunCommand, completedMinutes int, reason string) {
	emitEventApplied(a.ctx, a.input, EventAppliedData{
		RunId:           a.input.RunID,
		SimulateMinutes: completedMinutes,
		Kind:            "INTERVENTION",
		Action:          "CANCEL_NEXT_MEAL",
		TargetEventID:   cmd.TargetEventID,
		Status:          "REJECTED",
		Reason:          &reason,
	})
	if cmd.ReplyCh != nil {
		cmd.ReplyCh <- errors.New(reason)
	}
}

func (a *runActor) handleControl(cmd RunCommand, completedMinutes int) (shouldStop bool) {
	var replyErr error
	status := "APPLIED"
	var reason *string

	switch cmd.Action {
	case "PAUSE":
		a.flushTelemetry()
		a.paused = true
	case "RESUME":
		a.paused = false
	case "SET_SPEED":
		a.flushTelemetry()
		a.speed = clampSpeed(cmd.SpeedMultiplier)
		interval, _ := tickScheduleFor(a.speed)
		a.ticker.Reset(interval)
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

	suppressMeal := a.cancelNextMeal && isMealMinute(minute, a.mealMinutes)
	if suppressMeal {
		a.cancelNextMeal = false
	}

	var mealOutcome MealStepOutcome
	a.state, mealOutcome = StepMinuteWithMealControl(a.state, a.input, a.params, minute, extraFeedKg, suppressMeal)
	if mealOutcome.Triggered {
		if mealOutcome.Cancelled {
			reason := "CANCELLED_BY_INTERVENTION"
			emitEventApplied(a.ctx, a.input, EventAppliedData{
				RunId:           a.input.RunID,
				SimulateMinutes: minute,
				Kind:            "MEAL_FEED",
				Action:          "SCHEDULED_MEAL",
				Status:          "CANCELLED",
				Reason:          &reason,
				Details: map[string]any{
					"minuteOfDay":   mealOutcome.MinuteOfDay,
					"plannedFeedKg": mealOutcome.PlannedFeedKg,
				},
			})
		} else {
			emitEventApplied(a.ctx, a.input, EventAppliedData{
				RunId:           a.input.RunID,
				SimulateMinutes: minute,
				Kind:            "MEAL_FEED",
				Action:          "SCHEDULED_MEAL",
				Status:          "APPLIED",
				Details: map[string]any{
					"minuteOfDay":    mealOutcome.MinuteOfDay,
					"plannedFeedKg":  mealOutcome.PlannedFeedKg,
					"ingestedKg":     mealOutcome.IngestedKg,
					"uneatenFeedKg":  mealOutcome.UneatenFeedKg,
					"odMgL":          mealOutcome.OdMgL,
					"hypoxiaSkipped": mealOutcome.HypoxiaSkipped,
				},
			})
		}
	}
	a.lastBiomass = a.state.BiomassKg
	a.updateSummaryExtremes()
	a.recordTelemetryPoint(minute)
	a.processAlerts(minute)

	density, err := CalculateDensityKgM3(a.lastBiomass, a.input.TankVolumeM3)
	if err != nil {
		log.Printf("[run=%s] Erro no cálculo de densidade: %v", a.input.RunID, err)
		a.completeRun("FAILED", minute-1, err.Error())
		return false
	}
	dailyFeed := CalculateDailyFeedAmountKg(a.lastBiomass, a.input.DailyFeedRatePercent)

	if a.speed <= 10 || minute == 1 || minute == a.duration || minute%100 == 0 {
		log.Printf("[run=%s] min=%d/%d | biomassa=%.2fkg | densidade=%.2fkg/m3 | ração=%.2fkg/dia",
			a.input.RunID, minute, a.duration, a.lastBiomass, density, dailyFeed)
	}
	return true
}

func (a *runActor) completeRun(status string, completedMinutes int, failureReason string) {
	a.flushTelemetry()
	emitCompleted(a.ctx, a.input, RunResult{
		RunID:                 a.input.RunID,
		FinalStatus:           status,
		TotalSimulatedMinutes: completedMinutes,
		FinalBiomassKg:        a.lastBiomass,
		FailureReason:         failureReason,
		FinalSurvivalPct:      a.state.SurvivalPct,
		FinalFcr:              a.state.Fcr,
		MinOdMgL:              a.minOdMgL,
		MaxNh3MgL:             a.maxNh3MgL,
		MaxCo2MgL:             a.maxCo2MgL,
		MaxNo2MgL:             a.maxNo2MgL,
		TotalAlertsCount:      a.totalAlertsCount,
		CriticalAlertsCount:   a.criticalAlertsCount,
	})
}

func (a *runActor) updateSummaryExtremes() {
	if a.state.OdMgL < a.minOdMgL {
		a.minOdMgL = a.state.OdMgL
	}
	if a.state.Nh3MgL > a.maxNh3MgL {
		a.maxNh3MgL = a.state.Nh3MgL
	}
	if a.state.Co2MgL > a.maxCo2MgL {
		a.maxCo2MgL = a.state.Co2MgL
	}
	if a.state.No2MgL > a.maxNo2MgL {
		a.maxNo2MgL = a.state.No2MgL
	}
}

func (a *runActor) recordTelemetryPoint(minute int) {
	point := TelemetryPointData{
		SimulatedMinute:    minute,
		OdMgL:              a.state.OdMgL,
		OdSatPct:           a.state.OdSatPct,
		TempC:              a.state.TempC,
		Ph:                 a.state.Ph,
		TanMgL:             a.state.TanMgL,
		Nh3MgL:             a.state.Nh3MgL,
		No2MgL:             a.state.No2MgL,
		Co2MgL:             a.state.Co2MgL,
		AlkalinityMgLCaCO3: a.state.AlkalinityMgLCaCO3,
		LivingFishCount:    a.state.LivingFishCount,
		AvgWeightGrams:     a.state.AvgWeightGrams,
		BiomassKg:          a.state.BiomassKg,
		SurvivalPct:        a.state.SurvivalPct,
		Fcr:                a.state.Fcr,
		CumulativeFeedKg:   a.state.CumulativeFeedKg,
	}
	if len(a.telemetryBuffer) == 0 {
		a.batchStartedAt = time.Now()
	}
	a.telemetryBuffer = append(a.telemetryBuffer, point)

	limit := normalBatchSize
	if a.fastForward {
		limit = fastForwardBatchSize
	}
	if len(a.telemetryBuffer) >= limit || (!a.fastForward && time.Since(a.batchStartedAt) >= batchMaxWait) {
		a.flushTelemetry()
	}
}

func (a *runActor) flushTelemetry() {
	if len(a.telemetryBuffer) == 0 {
		return
	}
	points := a.telemetryBuffer
	a.telemetryBuffer = nil
	a.batchStartedAt = time.Time{}

	if a.input.Sink != nil {
		_ = a.input.Sink.PublishTelemetryBatch(context.WithoutCancel(a.ctx), TelemetryBatchData{
			RunID:           a.input.RunID,
			SpeedMultiplier: float64(a.speed),
			Points:          points,
		})
	}
}

func (a *runActor) processAlerts(minute int) {
	alerts := a.alerts.Evaluate(a.input.RunID, minute, a.state)
	for _, alert := range alerts {
		if a.input.Deduplicator != nil {
			shouldEmit, err := a.input.Deduplicator.ShouldEmit(a.ctx, a.input.RunID, alert.AlertType, alert.Severity)
			if err != nil {
				log.Printf("[run=%s] Erro ao verificar deduplicação de alerta (%s): %v", a.input.RunID, alert.AlertType, err)
			} else if !shouldEmit {
				continue
			}
		}
		if a.input.Sink != nil {
			_ = a.input.Sink.PublishAlert(context.WithoutCancel(a.ctx), alert)
		}
		a.totalAlertsCount++
		if alert.Severity == "CRITICAL" {
			a.criticalAlertsCount++
		}
	}
}
