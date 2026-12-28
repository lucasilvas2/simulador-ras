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
