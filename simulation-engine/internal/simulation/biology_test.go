package simulation

import (
	"math"
	"testing"
)

func almostEqual(a, b, tolerance float64) bool {
	return math.Abs(a-b) <= tolerance
}

func TestCalculateBiomassKg(t *testing.T) {
	tests := []struct {
		name           string
		fishCount      int
		avgWeightGrams float64
		wantKg         float64
	}{
		{
			name:           "lote padrão 1000 tilápias de 600g",
			fishCount:      1000,
			avgWeightGrams: 600.0,
			wantKg:         600.0,
		},
		{
			name:           "alevinos 33 unidades de 5g",
			fishCount:      33,
			avgWeightGrams: 5.0,
			wantKg:         0.165,
		},
		{
			name:           "tanque vazio retorna zero",
			fishCount:      0,
			avgWeightGrams: 500.0,
			wantKg:         0,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := CalculateBiomassKg(tc.fishCount, tc.avgWeightGrams)
			if !almostEqual(got, tc.wantKg, 1e-6) {
				t.Fatalf("CalculateBiomassKg(%d, %v) = %v; want %v",
					tc.fishCount, tc.avgWeightGrams, got, tc.wantKg)
			}
		})
	}
}

func TestCalculateDensityKgM3(t *testing.T) {
	tests := []struct {
		name      string
		biomassKg float64
		volumeM3  float64
		want      float64
		wantErr   bool
	}{
		{
			name:      "600kg em tanque de 10m3",
			biomassKg: 600.0,
			volumeM3:  10.0,
			want:      60.0,
			wantErr:   false,
		},
		{
			name:      "volume zero retorna erro",
			biomassKg: 600.0,
			volumeM3:  0,
			want:      0,
			wantErr:   true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := CalculateDensityKgM3(tc.biomassKg, tc.volumeM3)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v; wantErr = %v", err, tc.wantErr)
			}
			if !tc.wantErr && !almostEqual(got, tc.want, 1e-6) {
				t.Fatalf("got = %v; want %v", got, tc.want)
			}
		})
	}
}

func TestCalculateDailyFeedAmountKg(t *testing.T) {
	tests := []struct {
		name                 string
		biomassKg            float64
		dailyFeedRatePercent float64
		want                 float64
	}{
		{
			name:                 "600kg com taxa de 3%",
			biomassKg:            600.0,
			dailyFeedRatePercent: 3.0,
			want:                 18.0,
		},
		{
			name:                 "biomassa zero retorna zero",
			biomassKg:            0,
			dailyFeedRatePercent: 3.0,
			want:                 0,
		},
		{
			name:                 "taxa de alimentação zero retorna zero",
			biomassKg:            600.0,
			dailyFeedRatePercent: 0,
			want:                 0,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := CalculateDailyFeedAmountKg(tc.biomassKg, tc.dailyFeedRatePercent)
			if !almostEqual(got, tc.want, 1e-6) {
				t.Fatalf("got = %v; want %v", got, tc.want)
			}
		})
	}
}

func TestGoldenBiologicalFormulas(t *testing.T) {
	const tol = 1e-4
	params := DefaultBiologyParams()

	// Dia 0: 1000 peixes de 140g em 10m3
	b0 := CalculateBiomassKg(1000, 140.0)
	if math.Abs(b0-140.0) > tol {
		t.Fatalf("expected 140.0, got %v", b0)
	}
	dailyFeed := CalculateDailyFeedAmountKg(b0, 3.0) // 4.20 kg/dia
	if math.Abs(dailyFeed-4.20) > tol {
		t.Fatalf("expected 4.20, got %v", dailyFeed)
	}
	// FAO Fig 6.1: 45% PB -> 0.039 kg N-TAN / kg ração
	tanKgDay := CalculateTANProductionKgDay(dailyFeed, 45.0, params)
	if math.Abs(tanKgDay-0.1638) > tol {
		t.Fatalf("expected 0.1638, got %v", tanKgDay)
	}
	// FCR com GP = 150 kg e R = 210 kg -> 1.40
	fcr := CalculateFCR(210.0, 140.0, 290.0)
	if math.Abs(fcr-1.40) > tol {
		t.Fatalf("expected 1.40, got %v", fcr)
	}
	// Saturação O2 a 27°C deve ficar próxima de 7.95 mg/L
	odSat := CalculateSaturationODMgL(27.0)
	if odSat < 7.5 || odSat > 8.5 {
		t.Fatalf("unexpected O2 saturation at 27C: %v", odSat)
	}
	// NH3 não-ionizada cresce com pH e temperatura
	nh3Low := CalculateNH3MgL(1.0, 7.0, 27.0)
	nh3High := CalculateNH3MgL(1.0, 8.0, 27.0)
	if nh3High <= nh3Low {
		t.Fatalf("expected NH3 at pH 8 (%v) > pH 7 (%v)", nh3High, nh3Low)
	}
}

func TestStepMinute_StableVsAerationOff(t *testing.T) {
	input := RunInput{
		RunID:                "bio-test",
		FishCount:            1000,
		AvgWeightGrams:       600,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		AerationCapacity:     1.0,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.1889,
		WaterTempCelsius:     27.0,
		PH:                   7.2,
		AlkalinityMgLCaCO3:   90.0,
		DailyFeedRatePercent: 3.0,
		FeedMealsPerDay:      4,
		ProteinPercent:       28.0,
	}
	params := DefaultBiologyParams()

	// Estável por 60 min
	stable := NewInitialState(input)
	for m := 1; m <= 60; m++ {
		stable = StepMinute(stable, input, params, m, 0)
	}
	if stable.OdMgL < 5.0 {
		t.Fatalf("expected stable OD >= 5.0, got %.2f", stable.OdMgL)
	}

	// Sem aeração por 180 min -> queda severa de OD e aumento de CO2/TAN
	outage := NewInitialState(input)
	outage.AerationActive = false
	outage.RecirculationActive = false
	for m := 1; m <= 180; m++ {
		outage = StepMinute(outage, input, params, m, 0)
	}
	if outage.OdMgL >= 3.0 {
		t.Fatalf("expected hypoxic OD < 3.0 during outage, got %.2f", outage.OdMgL)
	}
	if outage.Co2MgL <= stable.Co2MgL {
		t.Fatalf("expected CO2 to rise during outage: outage=%.2f stable=%.2f", outage.Co2MgL, stable.Co2MgL)
	}
}

func TestNewInitialState_StabilizedNitrogenBaseline(t *testing.T) {
	input := RunInput{
		RunID:                "baseline-test",
		FishCount:            1000,
		AvgWeightGrams:       600,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		AerationCapacity:     1.0,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.1889,
		WaterTempCelsius:     27.0,
		PH:                   7.2,
		AlkalinityMgLCaCO3:   90.0,
		DailyFeedRatePercent: 3.0,
		FeedMealsPerDay:      4,
		ProteinPercent:       28.0,
	}

	state := NewInitialState(input)
	if state.TanMgL <= 0 {
		t.Fatalf("expected initial TAN > 0 for stabilized RAS, got %v", state.TanMgL)
	}
	if state.Nh3MgL <= 0 || state.Nh3MgL >= 0.02 {
		t.Fatalf("expected initial NH3 in (0, 0.02), got %v", state.Nh3MgL)
	}
	if state.No2MgL <= 0 {
		t.Fatalf("expected initial NO2 > 0 for stabilized RAS, got %v", state.No2MgL)
	}
}

func TestCalculateFCR_IgnoresNoiseBeforeMeaningfulGain(t *testing.T) {
	// Ganho residual de 0.0001 kg logo após a 1ª refeição não pode gerar FCR de 45000
	if got := CalculateFCR(4.5, 600.0, 600.0001); got != 0 {
		t.Fatalf("expected 0 when gain is below minimum threshold, got %v", got)
	}
	// Após ganho significativo (>= 0.5% da biomassa inicial = 3 kg), calcula normalmente
	if got := CalculateFCR(6.0, 600.0, 605.0); !almostEqual(got, 1.2, 1e-6) {
		t.Fatalf("expected 1.20, got %v", got)
	}
}

func TestStepMinute_HealthyRunConvergesToIdealFCR(t *testing.T) {
	input := RunInput{
		RunID:                "fcr-healthy-test",
		FishCount:            1000,
		AvgWeightGrams:       600,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		AerationCapacity:     1.0,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.1889,
		WaterTempCelsius:     27.0,
		PH:                   7.2,
		AlkalinityMgLCaCO3:   90.0,
		DailyFeedRatePercent: 3.0,
		FeedMealsPerDay:      4,
		ProteinPercent:       28.0,
	}
	params := DefaultBiologyParams()
	state := NewInitialState(input)

	maxFcr := 0.0
	for m := 1; m <= 3*1440; m++ {
		state = StepMinute(state, input, params, m, 0)
		if state.Fcr > maxFcr {
			maxFcr = state.Fcr
		}
	}

	if maxFcr > 10.0 {
		t.Fatalf("expected no extreme FCR spike after first meal, got maxFcr=%.2f", maxFcr)
	}
	if state.Fcr <= 0 || state.Fcr > 1.3 {
		t.Fatalf("expected final FCR in ideal range (0, 1.3], got %.4f (survival=%.1f%%, nh3=%.4f, od=%.2f)",
			state.Fcr, state.SurvivalPct, state.Nh3MgL, state.OdMgL)
	}
}

func TestResolveMealMinutes(t *testing.T) {
	// 1x/dia -> centro da janela diurna (12h00 = 720)
	single := ResolveMealMinutes(1, nil)
	if len(single) != 1 || single[0] != 720 {
		t.Fatalf("expected [720], got %v", single)
	}

	// 4x/dia -> 07h00, 11h00, 15h00, 19h00
	four := ResolveMealMinutes(4, nil)
	expectedFour := []int{420, 660, 900, 1140}
	if len(four) != len(expectedFour) {
		t.Fatalf("expected %v, got %v", expectedFour, four)
	}
	for i := range expectedFour {
		if four[i] != expectedFour[i] {
			t.Fatalf("index %d: expected %d, got %d", i, expectedFour[i], four[i])
		}
	}

	// Horários customizados (incluindo noturno) são preservados e ordenados sem duplicatas
	custom := ResolveMealMinutes(2, []int{1380, 60, 60, -5, 1440})
	expectedCustom := []int{60, 1380}
	if len(custom) != len(expectedCustom) {
		t.Fatalf("expected %v, got %v", expectedCustom, custom)
	}
	for i := range expectedCustom {
		if custom[i] != expectedCustom[i] {
			t.Fatalf("index %d: expected %d, got %d", i, expectedCustom[i], custom[i])
		}
	}

	// Custom inválido faz fallback para feedMealsPerDay; feedMealsPerDay <= 0 assume 1
	fallback := ResolveMealMinutes(0, []int{-1, 1440})
	if len(fallback) != 1 || fallback[0] != 720 {
		t.Fatalf("expected fallback [720], got %v", fallback)
	}
}

func TestIsMealMinute(t *testing.T) {
	meals := []int{420, 900}
	if !isMealMinute(420, meals) {
		t.Fatal("expected minute 420 to be a meal minute")
	}
	if !isMealMinute(1440+900, meals) {
		t.Fatal("expected day-wrapped minute 2340 to match 900")
	}
	if isMealMinute(421, meals) {
		t.Fatal("expected minute 421 not to be a meal minute")
	}
	if isMealMinute(420, nil) {
		t.Fatal("expected empty meal schedule to return false")
	}
}

func TestAdvanceDigestionPools_MassConservationAndLag(t *testing.T) {
	params := DefaultBiologyParams()
	state := SimulationState{
		TempC:     28.0,
		GutFeedKg: 1.0,
	}

	var totalSda, totalTan float64
	var peakSdaMin, peakTanMin int
	var maxSda, maxTan float64

	// Janela de 36h (2160 minutos) a 28°C -> convergência >= 99%
	for m := 1; m <= 2160; m++ {
		var sdaProc, tanProc float64
		state, sdaProc, tanProc = advanceDigestionPools(state, params)
		totalSda += sdaProc
		totalTan += tanProc
		if sdaProc > maxSda {
			maxSda = sdaProc
			peakSdaMin = m
		}
		if tanProc > maxTan {
			maxTan = tanProc
			peakTanMin = m
		}
	}

	if totalSda < 0.99 || totalSda > 1.0001 {
		t.Fatalf("expected SDA processed mass in [0.99, 1.0], got %.6f", totalSda)
	}
	if totalTan < 0.99 || totalTan > 1.0001 {
		t.Fatalf("expected TAN processed mass in [0.99, 1.0], got %.6f", totalTan)
	}
	if peakSdaMin >= peakTanMin {
		t.Fatalf("expected O2 peak (%d min) before TAN peak (%d min)", peakSdaMin, peakTanMin)
	}
	if peakSdaMin < 120 || peakSdaMin > 240 {
		t.Fatalf("expected O2 peak between 2h-4h (120-240 min), got %d min", peakSdaMin)
	}
	if peakTanMin < 180 || peakTanMin > 360 {
		t.Fatalf("expected TAN peak between 3h-6h (180-360 min), got %d min", peakTanMin)
	}
}

func TestAdvanceDigestionPools_TemperatureModulation(t *testing.T) {
	params := DefaultBiologyParams()
	runPeak := func(tempC float64) (int, float64) {
		state := SimulationState{TempC: tempC, GutFeedKg: 1.0}
		peakMin, maxRate := 0, 0.0
		for m := 1; m <= 720; m++ {
			var sdaProc float64
			state, sdaProc, _ = advanceDigestionPools(state, params)
			if sdaProc > maxRate {
				maxRate = sdaProc
				peakMin = m
			}
		}
		return peakMin, maxRate
	}

	coldPeakMin, coldMax := runPeak(24.0)
	warmPeakMin, warmMax := runPeak(30.0)
	if warmPeakMin >= coldPeakMin {
		t.Fatalf("expected warmer temp (30C peak=%d) to peak earlier than 24C (peak=%d)", warmPeakMin, coldPeakMin)
	}
	if warmMax <= coldMax {
		t.Fatalf("expected warmer temp (30C max=%.6f) to have higher peak than 24C (max=%.6f)", warmMax, coldMax)
	}
}

func TestStepMinute_HypoxiaRejectsMealAndStopsGrowth(t *testing.T) {
	input := RunInput{
		RunID:                "hypoxia-meal-test",
		FishCount:            1000,
		AvgWeightGrams:       500,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		AerationCapacity:     1.0,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.1889,
		WaterTempCelsius:     28.0,
		PH:                   7.2,
		AlkalinityMgLCaCO3:   90.0,
		DailyFeedRatePercent: 3.0,
		FeedMealsPerDay:      1, // dispara no minuto 720 (12h00)
		ProteinPercent:       28.0,
	}
	params := DefaultBiologyParams()
	state := NewInitialState(input)
	state.OdMgL = 2.5
	state.AerationActive = false
	initialWeight := state.AvgWeightGrams

	state = StepMinute(state, input, params, 720, 0)
	if state.GutFeedKg != 0 {
		t.Fatalf("expected GutFeedKg == 0 in hypoxia, got %v", state.GutFeedKg)
	}
	if state.UneatenFeedKg <= 0 {
		t.Fatalf("expected immediate UneatenFeedKg > 0 in hypoxia, got %v", state.UneatenFeedKg)
	}
	if state.AvgWeightGrams != initialWeight {
		t.Fatalf("expected no growth in hypoxia, got %v -> %v", initialWeight, state.AvgWeightGrams)
	}
}

func TestStepMinute_ZeroFeedGuardNoNaN(t *testing.T) {
	input := RunInput{
		FishCount:            100,
		AvgWeightGrams:       100,
		TankVolumeM3:         5,
		TotalSystemVolumeM3:  6,
		DailyFeedRatePercent: 0,
		FeedMealsPerDay:      2,
	}
	params := DefaultBiologyParams()
	state := NewInitialState(input)
	state = StepMinute(state, input, params, 420, 0)
	if math.IsNaN(state.AvgWeightGrams) || math.IsNaN(state.OdMgL) || math.IsNaN(state.TanMgL) {
		t.Fatalf("unexpected NaN in state: %+v", state)
	}
}

func TestStepMinute_MealFrequencyFlattensPeaks(t *testing.T) {
	runDay := func(meals int) (minOD, maxTAN float64) {
		input := RunInput{
			FishCount:            1000,
			AvgWeightGrams:       600,
			TankVolumeM3:         10,
			TotalSystemVolumeM3:  13.33,
			AerationCapacity:     0.6,
			RecirculationFlowM3h: 13.33,
			FreshWaterFlowM3h:    0.1889,
			WaterTempCelsius:     28.0,
			PH:                   7.2,
			AlkalinityMgLCaCO3:   90.0,
			DailyFeedRatePercent: 3.0,
			FeedMealsPerDay:      meals,
			ProteinPercent:       32.0,
		}
		params := DefaultBiologyParams()
		state := NewInitialState(input)
		minOD = state.OdMgL
		for m := 0; m < 1440; m++ {
			state = StepMinute(state, input, params, m, 0)
			if state.OdMgL < minOD {
				minOD = state.OdMgL
			}
			if state.TanMgL > maxTAN {
				maxTAN = state.TanMgL
			}
		}
		return minOD, maxTAN
	}

	minOD1, maxTAN1 := runDay(1)
	minOD6, maxTAN6 := runDay(6)
	if minOD1 >= minOD6 {
		t.Fatalf("expected 1x/day minOD (%.3f) < 6x/day minOD (%.3f)", minOD1, minOD6)
	}
	if maxTAN1 <= maxTAN6 {
		t.Fatalf("expected 1x/day maxTAN (%.4f) > 6x/day maxTAN (%.4f)", maxTAN1, maxTAN6)
	}
}

func TestNextScheduledMealAndSuppressMeal(t *testing.T) {
	nextMin, minOfDay, ok := NextScheduledMeal(421, 1440, []int{420, 900})
	if !ok || nextMin != 900 || minOfDay != 900 {
		t.Fatalf("expected (900, 900, true), got (%d, %d, %v)", nextMin, minOfDay, ok)
	}

	nextMin, minOfDay, ok = NextScheduledMeal(901, 1440, []int{420, 900})
	if ok || nextMin != 0 || minOfDay != 0 {
		t.Fatalf("expected (0, 0, false), got (%d, %d, %v)", nextMin, minOfDay, ok)
	}

	nextMin, minOfDay, ok = NextScheduledMeal(901, 2000, []int{420, 900})
	if !ok || nextMin != 1860 || minOfDay != 420 {
		t.Fatalf("expected (1860, 420, true), got (%d, %d, %v)", nextMin, minOfDay, ok)
	}

	input := RunInput{
		RunID:                "suppress-meal-test",
		FishCount:            1000,
		AvgWeightGrams:       500,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		AerationCapacity:     1.0,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.1889,
		WaterTempCelsius:     28.0,
		PH:                   7.2,
		AlkalinityMgLCaCO3:   90.0,
		DailyFeedRatePercent: 3.0,
		MealMinutesOfDay:     []int{420, 900},
		ProteinPercent:       28.0,
	}
	params := DefaultBiologyParams()
	state := NewInitialState(input)

	nextState, outcome := StepMinuteWithMealControl(state, input, params, 420, 0, true)
	if !outcome.Triggered || !outcome.Cancelled || outcome.MinuteOfDay != 420 || outcome.PlannedFeedKg <= 0 {
		t.Fatalf("unexpected outcome when meal suppressed: %+v", outcome)
	}
	if nextState.GutFeedKg != 0 {
		t.Fatalf("expected GutFeedKg == 0 when meal suppressed, got %v", nextState.GutFeedKg)
	}
	if nextState.CumulativeFeedKg != 0 {
		t.Fatalf("expected CumulativeFeedKg == 0 when meal suppressed, got %v", nextState.CumulativeFeedKg)
	}
}

func TestNewInitialState_SetsTargetTempC(t *testing.T) {
	state := NewInitialState(RunInput{
		TankVolumeM3:     10.0,
		WaterTempCelsius: 29.5,
		FishCount:        100,
		AvgWeightGrams:   50,
	})
	if state.TempC != 29.5 || state.TargetTempC != 29.5 {
		t.Fatalf("expected TempC and TargetTempC = 29.5, got TempC=%v TargetTempC=%v", state.TempC, state.TargetTempC)
	}
}

func TestStepTemperature_GradualCooling10m3(t *testing.T) {
	input := RunInput{TankVolumeM3: 10.0}
	state := SimulationState{TempC: 30.0, TargetTempC: 18.0}

	next := stepTemperature(state, input)
	delta := next.TempC - state.TempC

	// Esperado ~ -0.0083 °C/min no primeiro minuto para 10 m³ (30 -> 18 °C)
	if delta >= -0.0075 || delta <= -0.0095 {
		t.Fatalf("expected first-minute delta around -0.0083 °C, got %v (TempC=%v)", delta, next.TempC)
	}
	if next.TargetTempC != 18.0 {
		t.Fatalf("expected TargetTempC to remain 18.0, got %v", next.TargetTempC)
	}

	// Convergência prolongada sem overshoot
	cur := state
	for i := 0; i < 60*72; i++ {
		cur = stepTemperature(cur, input)
	}
	if cur.TempC < 18.0 || cur.TempC > 18.5 {
		t.Fatalf("expected TempC to converge near 18.0 without overshoot, got %v", cur.TempC)
	}
}

func TestEffectiveFCR_ByWeightStage(t *testing.T) {
	if got := effectiveFCR(5.0, 1.20); !almostEqual(got, 0.70, 1e-6) {
		t.Fatalf("expected 0.70 at 5g, got %v", got)
	}
	if got := effectiveFCR(150.0, 1.20); !almostEqual(got, 1.20, 1e-6) {
		t.Fatalf("expected 1.20 at 150g, got %v", got)
	}
	if got := effectiveFCR(300.0, 1.20); !almostEqual(got, 1.20, 1e-6) {
		t.Fatalf("expected 1.20 above 150g, got %v", got)
	}
	mid := effectiveFCR(77.5, 1.20)
	if !almostEqual(mid, 0.95, 1e-6) {
		t.Fatalf("expected 0.95 at midpoint 77.5g, got %v", mid)
	}
}

func TestStepMinute_Nursery80DaysApproachesEmbrapaBenchmark(t *testing.T) {
	input := RunInput{
		RunID:                "nursery-embrapa-80d",
		FishCount:            33,
		AvgWeightGrams:       5.0,
		TankVolumeM3:         1.0,
		TotalSystemVolumeM3:  1.33,
		DailyFeedRatePercent: 3.5,
		FeedMealsPerDay:      4,
		ProteinPercent:       30.0,
		WaterTempCelsius:     26.0,
		PH:                   7.2,
		AlkalinityMgLCaCO3:   90.0,
		AerationCapacity:     1.0,
		RecirculationFlowM3h: 1.33,
		FreshWaterFlowM3h:    0.02,
	}
	params := DefaultBiologyParams()
	state := NewInitialState(input)
	for m := 1; m <= 80*1440; m++ {
		state = StepMinute(state, input, params, m, 0)
	}
	if state.AvgWeightGrams < 110.0 || state.AvgWeightGrams > 180.0 {
		t.Fatalf("expected nursery final weight near Embrapa 146g range [110, 180], got %.2fg", state.AvgWeightGrams)
	}
	if state.Fcr < 0.70 || state.Fcr > 1.10 {
		t.Fatalf("expected nursery FCR in [0.70, 1.10], got %.2f", state.Fcr)
	}
}

func TestStepTemperature_ZeroTargetFallbackDoesNotDrift(t *testing.T) {
	input := RunInput{TankVolumeM3: 10.0}
	state := SimulationState{TempC: 27.0} // TargetTempC omitido (0)

	next := stepTemperature(state, input)
	if next.TempC != 27.0 {
		t.Fatalf("expected TempC to remain 27.0 when TargetTempC is zero, got %v", next.TempC)
	}
}

func TestStepMortalityAndMetrics_RealisticTiers(t *testing.T) {
	base := SimulationState{InitialFishCount: 1000, LivingFishCount: 1000, AvgWeightGrams: 200, OdMgL: 6.5, Nh3MgL: 0.005, No2MgL: 0.1}

	// Estresse moderado (OD 3.5, NH3 0.015, NO2 1.0): zero morte
	s := base
	s.OdMgL, s.Nh3MgL, s.No2MgL = 3.5, 0.015, 1.0
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount != 1000 {
		t.Fatalf("expected 0 deaths in moderate stress, got %d", 1000-s.LivingFishCount)
	}

	// Hipóxia crônica leve (OD 2.5 por 1h): ~0.6%/h (~6 peixes)
	s = base
	s.OdMgL = 2.5
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 990 || s.LivingFishCount > 998 {
		t.Fatalf("expected mild chronic loss at OD=2.5 (990..998), got %d", s.LivingFishCount)
	}

	// Hipóxia letal aguda (OD 1.0 por 1h): ~26%/h (~740 vivos)
	s = base
	s.OdMgL = 1.0
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 700 || s.LivingFishCount > 780 {
		t.Fatalf("expected acute loss at OD=1.0 (700..780), got %d", s.LivingFishCount)
	}

	// NH3 crônica leve (0.10 mg/L por 1h): ~0.3%/h (~3 peixes)
	s = base
	s.Nh3MgL = 0.10
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 994 || s.LivingFishCount > 999 {
		t.Fatalf("expected mild chronic loss at NH3=0.10 (994..999), got %d", s.LivingFishCount)
	}

	// NH3 moderada (0.50 mg/L por 1h): ~1.8%/h (~18 peixes)
	s = base
	s.Nh3MgL = 0.50
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 975 || s.LivingFishCount > 988 {
		t.Fatalf("expected moderate loss at NH3=0.50 (975..988), got %d", s.LivingFishCount)
	}

	// NH3 aguda (1.00 mg/L por 1h): ~11.3%/h (~887 vivos)
	s = base
	s.Nh3MgL = 1.00
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 875 || s.LivingFishCount > 900 {
		t.Fatalf("expected acute loss at NH3=1.00 (875..900), got %d", s.LivingFishCount)
	}

	// NO2 crônico (5.0 mg/L por 1h): ~0.3%/h (~3 peixes)
	s = base
	s.No2MgL = 5.0
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 994 || s.LivingFishCount > 999 {
		t.Fatalf("expected mild chronic loss at NO2=5.0 (994..999), got %d", s.LivingFishCount)
	}

	// NO2 agudo (15.0 mg/L por 1h): ~3.0%/h (~30 peixes)
	s = base
	s.No2MgL = 15.0
	for i := 0; i < 60; i++ {
		s = stepMortalityAndMetrics(s)
	}
	if s.LivingFishCount < 960 || s.LivingFishCount > 980 {
		t.Fatalf("expected acute loss at NO2=15.0 (960..980), got %d", s.LivingFishCount)
	}
}

func TestBiofilterFactors_ODAndTemp(t *testing.T) {
	if got := odBioFactor(4.5); got != 1.0 {
		t.Fatalf("expected odBioFactor=1.0 at OD=4.5, got %v", got)
	}
	if got := odBioFactor(2.75); !almostEqual(got, 0.625, 1e-6) {
		t.Fatalf("expected odBioFactor=0.625 at OD=2.75, got %v", got)
	}
	if got := odBioFactor(1.5); !almostEqual(got, 0.25, 1e-6) {
		t.Fatalf("expected odBioFactor=0.25 at OD=1.5, got %v", got)
	}
	if got := odBioFactor(0.75); !almostEqual(got, 0.15, 1e-6) {
		t.Fatalf("expected odBioFactor=0.15 at OD=0.75, got %v", got)
	}
	if got := odBioFactor(0.0); !almostEqual(got, 0.05, 1e-6) {
		t.Fatalf("expected odBioFactor=0.05 at OD=0.0, got %v", got)
	}
	if got := odBioFactor(-0.5); !almostEqual(got, 0.05, 1e-6) {
		t.Fatalf("expected odBioFactor=0.05 at OD=-0.5, got %v", got)
	}

	if got := tempBioFactor(28.0); got != 1.0 {
		t.Fatalf("expected tempBioFactor=1.0 at 28C, got %v", got)
	}
	if got := tempBioFactor(25.0); got != 1.0 {
		t.Fatalf("expected tempBioFactor=1.0 at 25C, got %v", got)
	}
	if got := tempBioFactor(32.0); got != 1.0 {
		t.Fatalf("expected tempBioFactor=1.0 at 32C, got %v", got)
	}
	if got := tempBioFactor(17.5); !almostEqual(got, 0.60, 1e-6) {
		t.Fatalf("expected tempBioFactor=0.60 at 17.5C, got %v", got)
	}
	if got := tempBioFactor(10.0); !almostEqual(got, 0.20, 1e-6) {
		t.Fatalf("expected tempBioFactor=0.20 at 10C, got %v", got)
	}
	if got := tempBioFactor(35.0); !almostEqual(got, 0.60, 1e-6) {
		t.Fatalf("expected tempBioFactor=0.60 at 35C, got %v", got)
	}
	if got := tempBioFactor(38.0); !almostEqual(got, 0.20, 1e-6) {
		t.Fatalf("expected tempBioFactor=0.20 at 38C, got %v", got)
	}
	if got := tempBioFactor(8.0); !almostEqual(got, 0.20, 1e-6) {
		t.Fatalf("expected tempBioFactor=0.20 at 8C, got %v", got)
	}
	if got := tempBioFactor(40.0); !almostEqual(got, 0.20, 1e-6) {
		t.Fatalf("expected tempBioFactor=0.20 at 40C, got %v", got)
	}
}

func TestStepNitrogenCycle_NitriteAccumulatesUnderOrganicOverload(t *testing.T) {
	input := RunInput{
		FishCount:            1000,
		AvgWeightGrams:       140,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.05,
		DailyFeedRatePercent: 3.0,
		ProteinPercent:       32.0,
		WaterTempCelsius:     28.0,
		PH:                   7.2,
	}
	params := DefaultBiologyParams()
	healthy := NewInitialState(input)
	overloaded := NewInitialState(input)
	overloaded.UneatenFeedKg = 2.0

	for m := 1; m <= 60; m++ {
		healthy = StepMinute(healthy, input, params, m, 0)
		overloaded = StepMinute(overloaded, input, params, m, 0.05)
	}
	if overloaded.No2MgL <= healthy.No2MgL*1.5 {
		t.Fatalf("expected higher NO2 accumulation under overload (healthy=%.3f, overloaded=%.3f)", healthy.No2MgL, overloaded.No2MgL)
	}
}

func TestStepDissolvedOxygen_OverfeedingSmoothDecay(t *testing.T) {
	input := RunInput{
		FishCount:            1000,
		AvgWeightGrams:       600,
		TankVolumeM3:         10,
		TotalSystemVolumeM3:  13.33,
		RecirculationFlowM3h: 13.33,
		FreshWaterFlowM3h:    0.1889,
		AerationCapacity:     1.0,
		DailyFeedRatePercent: 3.0,
		ProteinPercent:       28.0,
		WaterTempCelsius:     27.0,
		PH:                   7.2,
	}
	params := DefaultBiologyParams()
	state := NewInitialState(input)

	for m := 1; m <= 59; m++ {
		state = StepMinute(state, input, params, m, 0)
	}

	// Sobrecarga severa (18 kg): no 1o minuto nao deve zerar o OD instantaneamente
	state = StepMinute(state, input, params, 60, 18.0)
	if state.OdMgL <= 4.0 {
		t.Fatalf("expected smooth initial DO drop (> 4.0 mg/L at minute 60), got %.3f", state.OdMgL)
	}

	// Ao longo de 30 minutos a DBO deve reduzir gradualmente o OD para faixa de hipoxia (< 3.0 mg/L)
	for m := 61; m <= 90; m++ {
		state = StepMinute(state, input, params, m, 0)
	}
	if state.OdMgL >= 3.0 {
		t.Fatalf("expected gradual DO sag below 3.0 mg/L after 30 min of overfeeding, got %.3f", state.OdMgL)
	}
}
