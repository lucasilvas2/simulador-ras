package main

import (
	"simulador-ras/simulation-engine/internal/messaging"
	"slices"
	"testing"
)

func TestMapStartCommandPreservesMealMinutesOfDay(t *testing.T) {
	t.Run("copies FeedMealsPerDay and clones MealMinutesOfDay", func(t *testing.T) {
		originalMeals := []int{480, 720, 1080}
		cmd := messaging.StartCommand{
			RunID: "run-map-1",
			Batch: messaging.BatchConfig{
				FishCount:        1000,
				FeedMealsPerDay:  3,
				MealMinutesOfDay: originalMeals,
			},
			Simulation: messaging.SimulationConfig{
				DurationSimulatedMinutes: 1440,
				InitialSpeedMultiplier:   1,
			},
		}

		input := mapStartCommand(cmd, nil, nil)
		if input.FeedMealsPerDay != 3 {
			t.Fatalf("got FeedMealsPerDay=%d, want 3", input.FeedMealsPerDay)
		}
		want := []int{480, 720, 1080}
		if !slices.Equal(input.MealMinutesOfDay, want) {
			t.Fatalf("got MealMinutesOfDay=%v, want %v", input.MealMinutesOfDay, want)
		}

		originalMeals[0] = 999
		if !slices.Equal(input.MealMinutesOfDay, want) {
			t.Fatalf("mutating original slice mutated RunInput.MealMinutesOfDay: got %v, want %v", input.MealMinutesOfDay, want)
		}
	})

	t.Run("preserves nil when MealMinutesOfDay is omitted", func(t *testing.T) {
		cmd := messaging.StartCommand{
			RunID: "run-map-2",
			Batch: messaging.BatchConfig{
				FishCount:       1000,
				FeedMealsPerDay: 4,
			},
		}

		input := mapStartCommand(cmd, nil, nil)
		if input.FeedMealsPerDay != 4 {
			t.Fatalf("got FeedMealsPerDay=%d, want 4", input.FeedMealsPerDay)
		}
		if input.MealMinutesOfDay != nil {
			t.Fatalf("got MealMinutesOfDay=%v, want nil", input.MealMinutesOfDay)
		}
	})
}
