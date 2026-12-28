package simulation

import (
	"fmt"
	"math"
)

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

type BiologyParams struct {
	ReferenceTANFactorAt45Pct    float64 // 0.039 kg N-TAN / kg ração (FAO Fig. 6.1, 45% PB)
	ReferenceProteinPct          float64 // 45.0 %
	BiofilterO2PerKgTAN          float64 // 4.57 kg O2 / kg N-TAN (estequiometria nitrificação)
	FishO2ConsumptionKgPerKgFeed float64 // ex.: 0.25 kg O2 / kg ração (calibrável na Task 2)
	BaseFCR                      float64 // ex.: 1.40
}

func DefaultBiologyParams() BiologyParams {
	return BiologyParams{
		ReferenceTANFactorAt45Pct:    0.039,
		ReferenceProteinPct:          45.0,
		BiofilterO2PerKgTAN:          4.57,
		FishO2ConsumptionKgPerKgFeed: 0.25,
		BaseFCR:                      1.40,
	}
}

func CalculateTANProductionKgDay(dailyFeedKg, proteinPercent float64, params BiologyParams) float64 {
	if dailyFeedKg <= 0 || proteinPercent <= 0 || params.ReferenceProteinPct <= 0 {
		return 0
	}

	return dailyFeedKg * params.ReferenceTANFactorAt45Pct * (proteinPercent / params.ReferenceProteinPct)
}

func CalculateFCR(cumulativeFeedKg, initialBiomassKg, currentBiomassKg float64) float64 {

	gain := currentBiomassKg - initialBiomassKg
	if cumulativeFeedKg <= 0 || gain <= 0 {
		return 0
	}

	return cumulativeFeedKg / gain
}

func CalculateSaturationODMgL(tempC float64) float64 {
	tk := tempC + 273.15

	if tk <= 0 {
		return 0
	}

	lnCsat := -139.34411 +
		1.575701e5/tk -
		6.642308e7/(tk*tk) +
		1.243800e10/(tk*tk*tk) -
		8.621949e11/(tk*tk*tk*tk)
	return math.Exp(lnCsat)
}

func CalculateNH3MgL(tanMgL, ph, tempC float64) float64 {
	if tanMgL <= 0 {
		return 0
	}

	tk := tempC + 273.15
	if tk <= 0 {
		return 0
	}

	pka := 0.09018 + (2729.92 / tk)
	fraction := 1.0 / (1.0 + math.Pow(10, pka-ph))
	return tanMgL * fraction
}
