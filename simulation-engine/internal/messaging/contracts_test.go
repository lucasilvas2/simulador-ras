package messaging

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestContracts_JSONSerialization(t *testing.T) {
	controlJSON := `{"eventId":"e1","runId":"r1","occurredAt":"2026-12-22T03:01:10Z","schemaVersion":"1.0","action":"SET_SPEED","speedMultiplier":5}`
	var ctrl ControlCommand
	if err := json.Unmarshal([]byte(controlJSON), &ctrl); err != nil {
		t.Fatalf("unmarshal control failed: %v", err)
	}
	if ctrl.Action != "SET_SPEED" || ctrl.SpeedMultiplier != 5 {
		t.Fatalf("unexpected control struct: %+v", ctrl)
	}

	interveneJSON := `{"eventId":"e2","runId":"r1","occurredAt":"2026-12-22T03:02:00Z","schemaVersion":"1.0","action":"INJECT","eventType":"AERATION_OFF","targetEventId":null,"params":{"durationMinutes":null}}`
	var interv InterveneCommand
	if err := json.Unmarshal([]byte(interveneJSON), &interv); err != nil {
		t.Fatalf("unmarshal intervene failed: %v", err)
	}
	if interv.Action != "INJECT" || interv.EventType != "AERATION_OFF" {
		t.Fatalf("unexpected intervene struct: %+v", interv)
	}

	batch := TelemetryTickBatch{
		EventID:         "e3",
		RunID:           "r1",
		OccurredAt:      "2026-12-22T03:00:01Z",
		SchemaVersion:   "1.0",
		SpeedMultiplier: 1,
		Points:          []TelemetryPoint{{SimulatedMinute: 1, OdMgL: 6.48, BiomassKg: 600.1}},
	}
	raw, err := json.Marshal(batch)
	if err != nil || len(raw) == 0 {
		t.Fatalf("marshal telemetry batch failed: %v", err)
	}

	alert := AlertTriggered{
		EventID:         "e4",
		RunID:           "r1",
		OccurredAt:      "2026-12-22T03:00:14Z",
		SchemaVersion:   "1.0",
		SimulatedMinute: 140,
		Severity:        "CRITICAL",
		AlertType:       "DOBelowCriticalThreshold",
		Metric:          "OD",
		Value:           2.4,
		Threshold:       3.0,
		Message:         "OD crítico (2,40 mg/L) — acionar O₂ de emergência (< 20 min)",
	}
	rawAlert, err := json.Marshal(alert)
	if err != nil || len(rawAlert) == 0 {
		t.Fatalf("marshal alert failed: %v", err)
	}
}

func TestStartCommandUnmarshalMealMinutesOfDay(t *testing.T) {
	t.Run("with mealMinutesOfDay", func(t *testing.T) {
		payload := `{
			"eventId": "e-start-1",
			"runId": "r1",
			"occurredAt": "2026-12-29T19:00:00Z",
			"schemaVersion": "1.0",
			"tank": {"volumeM3": 100},
			"batch": {
				"fishCount": 5000,
				"initialAvgWeightGrams": 120,
				"dailyFeedRatePercent": 3.0,
				"feedMealsPerDay": 2,
				"mealMinutesOfDay": [480, 1080],
				"proteinPercent": 32
			},
			"simulation": {"durationSimulatedMinutes": 1440, "initialSpeedMultiplier": 1}
		}`

		var cmd StartCommand
		if err := json.Unmarshal([]byte(payload), &cmd); err != nil {
			t.Fatalf("unmarshal start command failed: %v", err)
		}
		want := []int{480, 1080}
		if !slices.Equal(cmd.Batch.MealMinutesOfDay, want) {
			t.Fatalf("got MealMinutesOfDay=%v, want %v", cmd.Batch.MealMinutesOfDay, want)
		}
	})

	t.Run("without mealMinutesOfDay", func(t *testing.T) {
		payload := `{
			"eventId": "e-start-2",
			"runId": "r2",
			"occurredAt": "2026-12-29T19:00:00Z",
			"schemaVersion": "1.0",
			"tank": {"volumeM3": 100},
			"batch": {
				"fishCount": 5000,
				"initialAvgWeightGrams": 120,
				"dailyFeedRatePercent": 3.0,
				"feedMealsPerDay": 2,
				"proteinPercent": 32
			},
			"simulation": {"durationSimulatedMinutes": 1440, "initialSpeedMultiplier": 1}
		}`

		var cmd StartCommand
		if err := json.Unmarshal([]byte(payload), &cmd); err != nil {
			t.Fatalf("unmarshal start command failed: %v", err)
		}
		if cmd.Batch.MealMinutesOfDay != nil {
			t.Fatalf("got MealMinutesOfDay=%v, want nil", cmd.Batch.MealMinutesOfDay)
		}
	})

	t.Run("with null mealMinutesOfDay", func(t *testing.T) {
		payload := `{"runId":"run-3","batch":{"fishCount":100,"feedMealsPerDay":4,"mealMinutesOfDay":null}}`

		var cmd StartCommand
		if err := json.Unmarshal([]byte(payload), &cmd); err != nil {
			t.Fatalf("unmarshal start command failed: %v", err)
		}
		if cmd.Batch.MealMinutesOfDay != nil {
			t.Fatalf("got MealMinutesOfDay=%v, want nil", cmd.Batch.MealMinutesOfDay)
		}
	})
}
