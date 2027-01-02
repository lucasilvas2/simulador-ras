package simulation

import (
	"context"
	"sync"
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

func TestRunnerEmitsMealFeedAppliedEvent(t *testing.T) {
	sink := &fakeEventSink{}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	Run(ctx, RunInput{
		RunID:                    "run-meal-feed-event",
		FishCount:                1000,
		AvgWeightGrams:           500,
		TankVolumeM3:             10,
		TotalSystemVolumeM3:      13.33,
		AerationCapacity:         1.0,
		RecirculationFlowM3h:     13.33,
		FreshWaterFlowM3h:        0.1889,
		WaterTempCelsius:         28.0,
		PH:                       7.2,
		AlkalinityMgLCaCO3:       90.0,
		DailyFeedRatePercent:     3.0,
		MealMinutesOfDay:         []int{5},
		ProteinPercent:           28.0,
		DurationSimulatedMinutes: 10,
		SpeedMultiplier:          1_000_000,
		Sink:                     sink,
	})

	var found *EventAppliedData
	for i := range sink.eventsApplied {
		ev := &sink.eventsApplied[i]
		if ev.Kind == "MEAL_FEED" {
			found = ev
			break
		}
	}
	if found == nil {
		t.Fatalf("expected MEAL_FEED event to be emitted, got %+v", sink.eventsApplied)
	}
	if found.Action != "SCHEDULED_MEAL" || found.Status != "APPLIED" || found.SimulateMinutes != 5 {
		t.Fatalf("unexpected MEAL_FEED metadata: %+v", *found)
	}
	if found.TargetEventID != nil || found.Reason != nil {
		t.Fatalf("expected TargetEventID == nil and Reason == nil for APPLIED meal, got target=%v reason=%v", found.TargetEventID, found.Reason)
	}
	if found.Details == nil {
		t.Fatal("expected MEAL_FEED Details to be non-nil")
	}
	if mod, ok := found.Details["minuteOfDay"].(int); !ok || mod != 5 {
		t.Fatalf("expected details.minuteOfDay == 5, got %#v", found.Details["minuteOfDay"])
	}
	planned, okPlanned := found.Details["plannedFeedKg"].(float64)
	if !okPlanned || planned <= 0 {
		t.Fatalf("expected details.plannedFeedKg > 0, got %#v", found.Details["plannedFeedKg"])
	}
	if ingested, ok := found.Details["ingestedKg"].(float64); !ok || ingested != planned {
		t.Fatalf("expected details.ingestedKg == plannedFeedKg (%v), got %#v", planned, found.Details["ingestedKg"])
	}
	if uneaten, ok := found.Details["uneatenFeedKg"].(float64); !ok || uneaten != 0 {
		t.Fatalf("expected details.uneatenFeedKg == 0, got %#v", found.Details["uneatenFeedKg"])
	}
	if od, ok := found.Details["odMgL"].(float64); !ok || od < 3.0 {
		t.Fatalf("expected details.odMgL >= 3.0, got %#v", found.Details["odMgL"])
	}
	if skipped, ok := found.Details["hypoxiaSkipped"].(bool); !ok || skipped {
		t.Fatalf("expected details.hypoxiaSkipped == false, got %#v", found.Details["hypoxiaSkipped"])
	}
}

func TestRunnerEmitsMealFeedAppliedWithHypoxia(t *testing.T) {
	sink := &recordingEventSink{}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	Run(ctx, RunInput{
		RunID:                    "run-meal-feed-hypoxia",
		FishCount:                20000,
		AvgWeightGrams:           500,
		TankVolumeM3:             10,
		TotalSystemVolumeM3:      13.33,
		AerationCapacity:         0.0,
		RecirculationFlowM3h:     13.33,
		FreshWaterFlowM3h:        0.0,
		WaterTempCelsius:         28.0,
		PH:                       7.2,
		AlkalinityMgLCaCO3:       90.0,
		DailyFeedRatePercent:     3.0,
		MealMinutesOfDay:         []int{5},
		ProteinPercent:           28.0,
		DurationSimulatedMinutes: 6,
		SpeedMultiplier:          1_000_000,
		ScheduledFaults: []ScheduledFaultInput{
			{
				FaultEventID:    "fault-aeration-off-hypoxia",
				Type:            "AERATION_OFF",
				StartMinute:     1,
				DurationMinutes: 10,
			},
		},
		Sink: sink,
	})

	var odAt5 float64
	var foundOdAt5 bool
	for _, b := range sink.batches {
		for _, p := range b.Points {
			if p.SimulatedMinute == 5 {
				odAt5 = p.OdMgL
				foundOdAt5 = true
				break
			}
		}
	}
	if !foundOdAt5 {
		t.Fatal("expected telemetry point at simulated minute 5")
	}
	if odAt5 >= 3.0 {
		t.Fatalf("expected OdMgL < 3.0 at minute 5 to trigger hypoxia, got %v", odAt5)
	}

	var found *EventAppliedData
	for i := range sink.eventsApplied {
		ev := &sink.eventsApplied[i]
		if ev.Kind == "MEAL_FEED" && ev.SimulateMinutes == 5 {
			found = ev
			break
		}
	}
	if found == nil {
		t.Fatalf("expected MEAL_FEED event at minute 5, got %+v", sink.eventsApplied)
	}
	if found.Action != "SCHEDULED_MEAL" || found.Status != "APPLIED" {
		t.Fatalf("expected MEAL_FEED Action=SCHEDULED_MEAL Status=APPLIED, got %+v", *found)
	}
	if od, ok := found.Details["odMgL"].(float64); !ok || od >= 3.0 {
		t.Fatalf("expected details.odMgL < 3.0, got %#v", found.Details["odMgL"])
	}
	if skipped, ok := found.Details["hypoxiaSkipped"].(bool); !ok || !skipped {
		t.Fatalf("expected details.hypoxiaSkipped == true, got %#v", found.Details["hypoxiaSkipped"])
	}
	if ingested, ok := found.Details["ingestedKg"].(float64); !ok || ingested != 0.0 {
		t.Fatalf("expected details.ingestedKg == 0.0, got %#v", found.Details["ingestedKg"])
	}
	planned, okPlanned := found.Details["plannedFeedKg"].(float64)
	if !okPlanned || planned <= 0 {
		t.Fatalf("expected details.plannedFeedKg > 0, got %#v", found.Details["plannedFeedKg"])
	}
	uneaten, okUneaten := found.Details["uneatenFeedKg"].(float64)
	if !okUneaten || uneaten != planned {
		t.Fatalf("expected details.uneatenFeedKg == plannedFeedKg (%v), got %#v", planned, found.Details["uneatenFeedKg"])
	}
}

type recordingEventSink struct {
	mu            sync.Mutex
	eventsApplied []EventAppliedData
	batches       []TelemetryBatchData
	onEvent       func(EventAppliedData)
}

func (s *recordingEventSink) PublishEventApplied(_ context.Context, data EventAppliedData) error {
	s.mu.Lock()
	s.eventsApplied = append(s.eventsApplied, data)
	cb := s.onEvent
	s.mu.Unlock()
	if cb != nil {
		cb(data)
	}
	return nil
}

func (s *recordingEventSink) PublishTelemetryBatch(_ context.Context, batch TelemetryBatchData) error {
	s.mu.Lock()
	s.batches = append(s.batches, batch)
	s.mu.Unlock()
	return nil
}

func (s *recordingEventSink) PublishAlert(_ context.Context, _ AlertData) error {
	return nil
}

func (s *recordingEventSink) PublishRunCompleted(_ context.Context, _ RunResult) error {
	return nil
}

func TestCancelNextMealIntervention(t *testing.T) {
	newInput := func(runID string, mealMinutes []int, duration int, speed int, sink EventSink) RunInput {
		return RunInput{
			RunID:                    runID,
			FishCount:                1000,
			AvgWeightGrams:           500,
			TankVolumeM3:             10,
			TotalSystemVolumeM3:      13.33,
			AerationCapacity:         1.0,
			RecirculationFlowM3h:     13.33,
			FreshWaterFlowM3h:        0.1889,
			WaterTempCelsius:         28.0,
			PH:                       7.2,
			AlkalinityMgLCaCO3:       90.0,
			DailyFeedRatePercent:     3.0,
			MealMinutesOfDay:         mealMinutes,
			ProteinPercent:           28.0,
			DurationSimulatedMinutes: duration,
			SpeedMultiplier:          speed,
			Sink:                     sink,
		}
	}

	t.Run("happy path cancels only the next meal", func(t *testing.T) {
		sink := &recordingEventSink{}
		mgr := NewRunManager()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()

		if err := mgr.Start(ctx, newInput("run-cancel-meal-ok", []int{5, 10}, 12, 1, sink)); err != nil {
			t.Fatalf("start failed: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-ok", RunCommand{Kind: "CONTROL", Action: "PAUSE"}); err != nil {
			t.Fatalf("pause failed: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-ok", RunCommand{
			Kind:      "INTERVENE",
			Action:    "CANCEL_NEXT_MEAL",
			EventType: "MEAL_FEED",
		}); err != nil {
			t.Fatalf("expected CANCEL_NEXT_MEAL to succeed, got: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-ok", RunCommand{Kind: "CONTROL", Action: "SET_SPEED", SpeedMultiplier: 1_000_000}); err != nil {
			t.Fatalf("set_speed failed: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-ok", RunCommand{Kind: "CONTROL", Action: "RESUME"}); err != nil {
			t.Fatalf("resume failed: %v", err)
		}
		mgr.Wait()

		var interventionEv *EventAppliedData
		var mealAt5, mealAt10 *EventAppliedData
		for i := range sink.eventsApplied {
			ev := &sink.eventsApplied[i]
			if ev.Kind == "INTERVENTION" && ev.Action == "CANCEL_NEXT_MEAL" {
				interventionEv = ev
			}
			if ev.Kind == "MEAL_FEED" && ev.SimulateMinutes == 5 {
				mealAt5 = ev
			}
			if ev.Kind == "MEAL_FEED" && ev.SimulateMinutes == 10 {
				mealAt10 = ev
			}
		}

		if interventionEv == nil {
			t.Fatalf("expected INTERVENTION CANCEL_NEXT_MEAL event, got %+v", sink.eventsApplied)
		}
		if interventionEv.Status != "APPLIED" {
			t.Fatalf("expected INTERVENTION Status=APPLIED, got %s", interventionEv.Status)
		}
		if nextMin, ok := interventionEv.Details["nextMealSimulatedMinute"].(int); !ok || nextMin != 5 {
			t.Fatalf("expected nextMealSimulatedMinute==5, got %#v", interventionEv.Details["nextMealSimulatedMinute"])
		}
		if nextMod, ok := interventionEv.Details["nextMealMinuteOfDay"].(int); !ok || nextMod != 5 {
			t.Fatalf("expected nextMealMinuteOfDay==5, got %#v", interventionEv.Details["nextMealMinuteOfDay"])
		}

		if mealAt5 == nil {
			t.Fatalf("expected MEAL_FEED event at minute 5, got %+v", sink.eventsApplied)
		}
		if mealAt5.Action != "SCHEDULED_MEAL" || mealAt5.Status != "CANCELLED" {
			t.Fatalf("expected minute 5 MEAL_FEED Action=SCHEDULED_MEAL Status=CANCELLED, got %+v", *mealAt5)
		}
		if mealAt5.Reason == nil || *mealAt5.Reason != "CANCELLED_BY_INTERVENTION" {
			t.Fatalf("expected minute 5 Reason=CANCELLED_BY_INTERVENTION, got %v", mealAt5.Reason)
		}
		if mod, ok := mealAt5.Details["minuteOfDay"].(int); !ok || mod != 5 {
			t.Fatalf("expected minute 5 Details[minuteOfDay]==5, got %#v", mealAt5.Details["minuteOfDay"])
		}
		if planned, ok := mealAt5.Details["plannedFeedKg"].(float64); !ok || planned <= 0 {
			t.Fatalf("expected minute 5 Details[plannedFeedKg]>0, got %#v", mealAt5.Details["plannedFeedKg"])
		}

		// Verify no feed was added to CumulativeFeedKg at minute 5
		var cumFeedAt5, cumFeedAt10 float64
		for _, b := range sink.batches {
			for _, p := range b.Points {
				if p.SimulatedMinute == 5 {
					cumFeedAt5 = p.CumulativeFeedKg
				}
				if p.SimulatedMinute == 10 {
					cumFeedAt10 = p.CumulativeFeedKg
				}
			}
		}
		if cumFeedAt5 != 0 {
			t.Fatalf("expected CumulativeFeedKg == 0 at minute 5 when meal is cancelled, got %v", cumFeedAt5)
		}
		if cumFeedAt10 <= 0 {
			t.Fatalf("expected CumulativeFeedKg > 0 at minute 10 when meal is applied, got %v", cumFeedAt10)
		}

		if mealAt10 == nil {
			t.Fatalf("expected MEAL_FEED event at minute 10, got %+v", sink.eventsApplied)
		}
		if mealAt10.Action != "SCHEDULED_MEAL" || mealAt10.Status != "APPLIED" {
			t.Fatalf("expected minute 10 MEAL_FEED Action=SCHEDULED_MEAL Status=APPLIED, got %+v", *mealAt10)
		}
	})

	t.Run("duplicate cancel is rejected", func(t *testing.T) {
		sink := &recordingEventSink{}
		mgr := NewRunManager()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()

		if err := mgr.Start(ctx, newInput("run-cancel-meal-dup", []int{5, 10}, 12, 1, sink)); err != nil {
			t.Fatalf("start failed: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-dup", RunCommand{Kind: "CONTROL", Action: "PAUSE"}); err != nil {
			t.Fatalf("pause failed: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-dup", RunCommand{
			Kind:      "INTERVENE",
			Action:    "CANCEL_NEXT_MEAL",
			EventType: "MEAL_FEED",
		}); err != nil {
			t.Fatalf("first CANCEL_NEXT_MEAL failed: %v", err)
		}
		err := mgr.Dispatch(ctx, "run-cancel-meal-dup", RunCommand{
			Kind:      "INTERVENE",
			Action:    "CANCEL_NEXT_MEAL",
			EventType: "MEAL_FEED",
		})
		if err == nil {
			t.Fatal("expected second CANCEL_NEXT_MEAL to return an error")
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-dup", RunCommand{Kind: "CONTROL", Action: "STOP"}); err != nil {
			t.Fatalf("stop failed: %v", err)
		}
		mgr.Wait()

		var rejected *EventAppliedData
		for i := range sink.eventsApplied {
			ev := &sink.eventsApplied[i]
			if ev.Kind == "INTERVENTION" && ev.Action == "CANCEL_NEXT_MEAL" && ev.Status == "REJECTED" {
				rejected = ev
				break
			}
		}
		if rejected == nil {
			t.Fatalf("expected REJECTED INTERVENTION event, got %+v", sink.eventsApplied)
		}
		if rejected.Reason == nil || *rejected.Reason != "NEXT_MEAL_ALREADY_CANCELLED" {
			t.Fatalf("expected Reason=NEXT_MEAL_ALREADY_CANCELLED, got %v", rejected.Reason)
		}
	})

	t.Run("no upcoming meal before end is rejected", func(t *testing.T) {
		meal2Ch := make(chan struct{}, 1)
		sink := &recordingEventSink{
			onEvent: func(ev EventAppliedData) {
				if ev.Kind == "MEAL_FEED" && ev.SimulateMinutes == 2 {
					select {
					case meal2Ch <- struct{}{}:
					default:
					}
				}
			},
		}
		mgr := NewRunManager()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()

		if err := mgr.Start(ctx, newInput("run-cancel-meal-none", []int{2}, 100, 20, sink)); err != nil {
			t.Fatalf("start failed: %v", err)
		}

		select {
		case <-meal2Ch:
		case <-ctx.Done():
			t.Fatal("timed out waiting for meal at minute 2")
		}

		if err := mgr.Dispatch(ctx, "run-cancel-meal-none", RunCommand{Kind: "CONTROL", Action: "PAUSE"}); err != nil {
			t.Fatalf("pause failed: %v", err)
		}
		err := mgr.Dispatch(ctx, "run-cancel-meal-none", RunCommand{
			Kind:      "INTERVENE",
			Action:    "CANCEL_NEXT_MEAL",
			EventType: "MEAL_FEED",
		})
		if err == nil {
			t.Fatal("expected CANCEL_NEXT_MEAL after last meal to return an error")
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-none", RunCommand{Kind: "CONTROL", Action: "RESUME"}); err != nil {
			t.Fatalf("resume failed: %v", err)
		}
		mgr.Wait()

		var rejected *EventAppliedData
		for i := range sink.eventsApplied {
			ev := &sink.eventsApplied[i]
			if ev.Kind == "INTERVENTION" && ev.Action == "CANCEL_NEXT_MEAL" && ev.Status == "REJECTED" {
				rejected = ev
				break
			}
		}
		if rejected == nil {
			t.Fatalf("expected REJECTED INTERVENTION event, got %+v", sink.eventsApplied)
		}
		if rejected.Reason == nil || *rejected.Reason != "NO_UPCOMING_MEAL_BEFORE_END" {
			t.Fatalf("expected Reason=NO_UPCOMING_MEAL_BEFORE_END, got %v", rejected.Reason)
		}
	})

	t.Run("invalid eventType is rejected", func(t *testing.T) {
		sink := &recordingEventSink{}
		mgr := NewRunManager()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()

		if err := mgr.Start(ctx, newInput("run-cancel-meal-invalid-type", []int{5, 10}, 12, 1, sink)); err != nil {
			t.Fatalf("start failed: %v", err)
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-invalid-type", RunCommand{Kind: "CONTROL", Action: "PAUSE"}); err != nil {
			t.Fatalf("pause failed: %v", err)
		}
		err := mgr.Dispatch(ctx, "run-cancel-meal-invalid-type", RunCommand{
			Kind:      "INTERVENE",
			Action:    "CANCEL_NEXT_MEAL",
			EventType: "AERATION_OFF",
		})
		if err == nil {
			t.Fatal("expected CANCEL_NEXT_MEAL with invalid eventType to return an error")
		}
		if err := mgr.Dispatch(ctx, "run-cancel-meal-invalid-type", RunCommand{Kind: "CONTROL", Action: "STOP"}); err != nil {
			t.Fatalf("stop failed: %v", err)
		}
		mgr.Wait()

		var rejected *EventAppliedData
		for i := range sink.eventsApplied {
			ev := &sink.eventsApplied[i]
			if ev.Kind == "INTERVENTION" && ev.Action == "CANCEL_NEXT_MEAL" && ev.Status == "REJECTED" {
				rejected = ev
				break
			}
		}
		if rejected == nil {
			t.Fatalf("expected REJECTED INTERVENTION event, got %+v", sink.eventsApplied)
		}
		if rejected.Reason == nil || *rejected.Reason != "invalid eventType for CANCEL_NEXT_MEAL" {
			t.Fatalf("expected Reason=%q, got %v", "invalid eventType for CANCEL_NEXT_MEAL", rejected.Reason)
		}
	})
}

func TestTickScheduleFor_New10MinBase(t *testing.T) {
	interval, batch := tickScheduleFor(1)
	if interval != 100*time.Millisecond || batch != 1 {
		t.Fatalf("expected 1x -> (100ms, 1), got (%v, %d)", interval, batch)
	}

	interval, batch = tickScheduleFor(10)
	if interval != 10*time.Millisecond || batch != 1 {
		t.Fatalf("expected 10x -> (10ms, 1), got (%v, %d)", interval, batch)
	}

	interval, batch = tickScheduleFor(50)
	if interval != 10*time.Millisecond || batch != 5 {
		t.Fatalf("expected 50x -> (10ms, 5), got (%v, %d)", interval, batch)
	}
}
