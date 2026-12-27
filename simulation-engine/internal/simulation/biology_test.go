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
