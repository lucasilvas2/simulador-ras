package simulation

import (
	"context"
	"testing"
	"time"
)

func TestRun_HighSpeedMultiplierDoesNotPanic(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	var result RunResult
	completed := false

	Run(ctx, RunInput{
		RunID:                    "run-high-speed",
		FishCount:                100,
		AvgWeightGrams:           50,
		TankVolumeM3:             10,
		DailyFeedRatePercent:     3,
		DurationSimulatedMinutes: 3,
		SpeedMultiplier:          2_000_000_000,
		OnCompleted: func(res RunResult) {
			completed = true
			result = res
		},
	})

	if !completed {
		t.Fatal("esperava que OnCompleted fosse chamado")
	}
	if result.FinalStatus != "COMPLETED" {
		t.Fatalf("esperava FinalStatus=COMPLETED, obtido %s", result.FinalStatus)
	}
	if result.TotalSimulatedMinutes != 3 {
		t.Fatalf("esperava TotalSimulatedMinutes=3, obtido %d", result.TotalSimulatedMinutes)
	}
}

func TestRun_CancelledStopsCleanly(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	var result RunResult
	completed := false

	Run(ctx, RunInput{
		RunID:                    "run-cancel",
		FishCount:                100,
		AvgWeightGrams:           50,
		TankVolumeM3:             10,
		DailyFeedRatePercent:     3,
		DurationSimulatedMinutes: 5,
		SpeedMultiplier:          0,
		OnCompleted: func(res RunResult) {
			completed = true
			result = res
		},
	})

	if !completed {
		t.Fatal("esperava que OnCompleted fosse chamado")
	}
	if result.FinalStatus != "STOPPED" {
		t.Fatalf("esperava FinalStatus=STOPPED, obtido %s", result.FinalStatus)
	}
}

func TestRun_InvalidTankVolume(t *testing.T) {
	ctx := context.Background()

	var result RunResult
	started := false
	completed := false
	Run(ctx, RunInput{
		RunID:                    "run-invalid-tank",
		FishCount:                100,
		AvgWeightGrams:           50,
		TankVolumeM3:             0, // Invalid tank volume
		DailyFeedRatePercent:     3,
		DurationSimulatedMinutes: 5,
		SpeedMultiplier:          1,
		OnStarted: func(string) {
			started = true
		},
		OnCompleted: func(res RunResult) {
			completed = true
			result = res
		},
	})

	if started {
		t.Fatal("não esperava que OnStarted fosse chamado com volume inválido")
	}

	if !completed {
		t.Fatal("esperava que OnCompleted fosse chamado")
	}
	if result.FinalStatus != "FAILED" {
		t.Fatalf("esperava FinalStatus=FAILED, obtido %s", result.FinalStatus)
	}
	if result.FailureReason != "Tank volume must be greater than zero." {
		t.Fatalf("esperava FailureReason='Tank volume must be greater than zero.', obtido '%s'", result.FailureReason)
	}
}

func TestRunWithCommands_PauseResumeAndStop(t *testing.T) {
	sink := &fakeEventSink{}
	mgr := NewRunManager()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	err := mgr.Start(ctx, RunInput{
		RunID:                    "run-control",
		FishCount:                100,
		AvgWeightGrams:           500,
		TankVolumeM3:             10,
		DailyFeedRatePercent:     3,
		DurationSimulatedMinutes: 100,
		SpeedMultiplier:          10,
		Sink:                     sink,
	})

	if err != nil {
		t.Fatalf("unexpected start error: %v", err)
	}

	if err := mgr.Dispatch(ctx, "run-control", RunCommand{Kind: "CONTROL", Action: "PAUSE"}); err != nil {
		t.Fatalf("pause failed: %v", err)
	}
	if err := mgr.Dispatch(ctx, "run-control", RunCommand{Kind: "CONTROL", Action: "SET_SPEED", SpeedMultiplier: 5}); err != nil {
		t.Fatalf("set_speed while paused failed: %v", err)
	}
	if err := mgr.Dispatch(ctx, "run-control", RunCommand{Kind: "CONTROL", Action: "RESUME"}); err != nil {
		t.Fatalf("resume failed: %v", err)
	}
	if err := mgr.Dispatch(ctx, "run-control", RunCommand{Kind: "CONTROL", Action: "STOP"}); err != nil {
		t.Fatalf("stop failed: %v", err)
	}
	mgr.Wait()

	if len(sink.completed) != 1 || sink.completed[0].FinalStatus != "STOPPED" {
		t.Fatalf("expected STOPPED completion, got %+v", sink.completed)
	}
	if len(sink.eventsApplied) < 4 {
		t.Fatalf("expected RUN_STARTED + PAUSE + SET_SPEED + RESUME + STOP events, got %d", len(sink.eventsApplied))
	}
}

func TestRunner_IntegratesBiologyAndFaults(t *testing.T) {
	sink := &fakeEventSink{}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	var result RunResult
	Run(ctx, RunInput{
		RunID:                    "run-bio-faults",
		FishCount:                1000,
		AvgWeightGrams:           600,
		TankVolumeM3:             10,
		TotalSystemVolumeM3:      13.33,
		AerationCapacity:         1.0,
		RecirculationFlowM3h:     13.33,
		FreshWaterFlowM3h:        0.1889,
		WaterTempCelsius:         27.0,
		PH:                       7.2,
		AlkalinityMgLCaCO3:       90.0,
		DailyFeedRatePercent:     3.0,
		FeedMealsPerDay:          4,
		ProteinPercent:           28.0,
		DurationSimulatedMinutes: 15,
		SpeedMultiplier:          1_000_000,
		Sink:                     sink,
		ScheduledFaults: []ScheduledFaultInput{
			{FaultEventID: "f-aeration", Type: "AERATION_OFF", StartMinute: 3, DurationMinutes: 5},
		},
		OnCompleted: func(res RunResult) {
			result = res
		},
	})

	if result.FinalStatus != "COMPLETED" {
		t.Fatalf("expected COMPLETED, got %s", result.FinalStatus)
	}
	if result.FinalBiomassKg <= 0 {
		t.Fatalf("expected FinalBiomassKg > 0, got %v", result.FinalBiomassKg)
	}
	if result.FinalSurvivalPct <= 0 || result.FinalSurvivalPct > 100 {
		t.Fatalf("unexpected FinalSurvivalPct: %v", result.FinalSurvivalPct)
	}

	var sawStarted, sawEnded bool
	for _, ev := range sink.eventsApplied {
		if ev.Kind == "FAULT_STARTED" {
			sawStarted = true
		}
		if ev.Kind == "FAULT_ENDED" {
			sawEnded = true
		}
	}
	if !sawStarted || !sawEnded {
		t.Fatalf("expected FAULT_STARTED and FAULT_ENDED, got %+v", sink.eventsApplied)
	}
}

type orderedEventSink struct {
	order   []string
	batches []TelemetryBatchData
	alerts  []AlertData
	results []RunResult
}

func (s *orderedEventSink) PublishEventApplied(ctx context.Context, data EventAppliedData) error {
	return nil
}

func (s *orderedEventSink) PublishTelemetryBatch(ctx context.Context, batch TelemetryBatchData) error {
	s.order = append(s.order, "telemetry")
	s.batches = append(s.batches, batch)
	return nil
}

func (s *orderedEventSink) PublishAlert(ctx context.Context, alert AlertData) error {
	s.order = append(s.order, "alert")
	s.alerts = append(s.alerts, alert)
	return nil
}

func (s *orderedEventSink) PublishRunCompleted(ctx context.Context, result RunResult) error {
	s.order = append(s.order, "completed")
	s.results = append(s.results, result)
	return nil
}

type dedupOnceStub struct {
	seen map[string]bool
}

func (d *dedupOnceStub) ShouldEmit(ctx context.Context, runID string, alertType string, severity string) (bool, error) {
	if d.seen == nil {
		d.seen = make(map[string]bool)
	}
	key := alertType + ":" + severity
	if d.seen[key] {
		return false, nil
	}
	d.seen[key] = true
	return true, nil
}

func TestRunner_BatchingAlertsAndSummaryOrder(t *testing.T) {
	sink := &orderedEventSink{}
	dedup := &dedupOnceStub{}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	var result RunResult
	Run(ctx, RunInput{
		RunID:                    "run-batch-alerts",
		FishCount:                2000,
		AvgWeightGrams:           600,
		TankVolumeM3:             10,
		TotalSystemVolumeM3:      13.33,
		AerationCapacity:         0.0, // Força queda de OD -> alertas de OD
		RecirculationFlowM3h:     13.33,
		FreshWaterFlowM3h:        0.0,
		WaterTempCelsius:         28.0,
		PH:                       7.5,
		AlkalinityMgLCaCO3:       90.0,
		DailyFeedRatePercent:     4.0,
		FeedMealsPerDay:          4,
		ProteinPercent:           32.0,
		DurationSimulatedMinutes: 25, // 2 lotes de 10 + 1 lote final de 5
		SpeedMultiplier:          1_000_000,
		Sink:                     sink,
		Deduplicator:             dedup,
		OnCompleted: func(res RunResult) {
			result = res
		},
	})

	if result.FinalStatus != "COMPLETED" {
		t.Fatalf("expected COMPLETED, got %s", result.FinalStatus)
	}

	// 1. Todos os 25 minutos devem ter sido entregues em lotes
	totalPoints := 0
	for _, b := range sink.batches {
		totalPoints += len(b.Points)
	}
	if totalPoints != 25 {
		t.Fatalf("expected 25 telemetry points across batches, got %d", totalPoints)
	}

	// 2. O último lote de telemetria deve ocorrer antes de RunCompleted
	if len(sink.order) < 2 || sink.order[len(sink.order)-1] != "completed" {
		t.Fatalf("expected completed to be last event, got %v", sink.order)
	}
	lastTelemetryIdx := -1
	for i, kind := range sink.order {
		if kind == "telemetry" {
			lastTelemetryIdx = i
		}
	}
	if lastTelemetryIdx == -1 || lastTelemetryIdx > len(sink.order)-2 {
		t.Fatalf("expected telemetry batch before completed, order=%v", sink.order)
	}

	// 3. Deduplicação limita alertas emitidos e SummaryMetrics reflete os extremos
	if result.TotalAlertsCount == 0 || result.TotalAlertsCount != len(sink.alerts) {
		t.Fatalf("expected TotalAlertsCount == len(sink.alerts) > 0, got %d vs %d", result.TotalAlertsCount, len(sink.alerts))
	}
	if result.MinOdMgL < 0 || result.MinOdMgL >= 6.0 {
		t.Fatalf("expected MinOdMgL to reflect OD drop, got %v", result.MinOdMgL)
	}
	if result.MaxCo2MgL <= 0 || result.MaxNh3MgL <= 0 || result.MaxNo2MgL < 0 {
		t.Fatalf("expected valid max gas/nitrogen metrics, got co2=%v nh3=%v no2=%v", result.MaxCo2MgL, result.MaxNh3MgL, result.MaxNo2MgL)
	}
	if result.FinalFcr < 0 {
		t.Fatalf("expected non-negative FinalFcr, got %v", result.FinalFcr)
	}
}
