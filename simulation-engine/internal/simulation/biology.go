package simulation

import "fmt"

// CalculateBiomassKg calcula a biomassa total em kg: B = (N * W_avg) / 1000.
func CalculateBiomassKg(fishCount int, avgWeightGrams float64) float64 {
	if fishCount <= 0 || avgWeightGrams <= 0 {
		return 0
	}
	return (float64(fishCount) * avgWeightGrams) / 1000.0
}

// CalculateDensityKgM3 calcula a densidade de estocagem em kg/m3: D = B / V_tanque.
func CalculateDensityKgM3(biomassKg, volumeM3 float64) (float64, error) {
	if volumeM3 <= 0 {
		return 0, fmt.Errorf("tank volume must be greater than zero, got %v", volumeM3)
	}
	if biomassKg <= 0 {
		return 0, nil
	}
	return biomassKg / volumeM3, nil
}

// CalculateDailyFeedAmountKg calcula a ração diária em kg: R_dia = B * (T_arr / 100).
// Retorna 0 quando não há biomassa ou a taxa de alimentação é zero/negativa.
func CalculateDailyFeedAmountKg(biomassKg, dailyFeedRatePercent float64) float64 {
	if biomassKg <= 0 || dailyFeedRatePercent <= 0 {
		return 0
	}
	return biomassKg * (dailyFeedRatePercent / 100.0)
}
