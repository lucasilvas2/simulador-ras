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
