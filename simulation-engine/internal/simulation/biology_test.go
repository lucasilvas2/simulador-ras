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
		stable = StepMinute(stable, input, params, 0)
	}
	if stable.OdMgL < 5.0 {
		t.Fatalf("expected stable OD >= 5.0, got %.2f", stable.OdMgL)
	}

	// Sem aeração por 180 min -> queda severa de OD e aumento de CO2/TAN
	outage := NewInitialState(input)
	outage.AerationActive = false
	outage.RecirculationActive = false
	for m := 1; m <= 180; m++ {
		outage = StepMinute(outage, input, params, 0)
	}
	if outage.OdMgL >= 3.0 {
		t.Fatalf("expected hypoxic OD < 3.0 during outage, got %.2f", outage.OdMgL)
	}
	if outage.Co2MgL <= stable.Co2MgL {
		t.Fatalf("expected CO2 to rise during outage: outage=%.2f stable=%.2f", outage.Co2MgL, stable.Co2MgL)
	}
}
