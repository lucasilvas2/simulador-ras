package simulation

import (
	"fmt"
	"math"
	"sort"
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
	FishO2ConsumptionKgPerKgFeed float64 // ex.: 0.25 kg O2 / kg ração
	BaseFCR                      float64 // ex.: 1.40
	BasalO2Fraction              float64 // fração basal contínua do orçamento de O2
	BasalTANFraction             float64 // fração basal contínua do orçamento de TAN
	GutEmptyingRatePerMin        float64 // k1 a 28°C (min^-1)
	SdaAssimilationRatePerMin    float64 // k2_O2 a 28°C (min^-1)
	TanExcretionRatePerMin       float64 // k2_TAN a 28°C (min^-1)
	UneatenDecayRatePerMin       float64 // k_bod a 28°C (min^-1, meia-vida ~9.6h)
}

func DefaultBiologyParams() BiologyParams {
	return BiologyParams{
		ReferenceTANFactorAt45Pct:    0.039,
		ReferenceProteinPct:          45.0,
		BiofilterO2PerKgTAN:          4.57,
		FishO2ConsumptionKgPerKgFeed: 0.25,
		BaseFCR:                      1.20,
		BasalO2Fraction:              0.30,
		BasalTANFraction:             0.15,
		GutEmptyingRatePerMin:        0.0085,
		SdaAssimilationRatePerMin:    0.0045,
		TanExcretionRatePerMin:       0.0025,
		UneatenDecayRatePerMin:       0.0012,
	}
}

func CalculateTANProductionKgDay(dailyFeedKg, proteinPercent float64, params BiologyParams) float64 {
	if dailyFeedKg <= 0 || proteinPercent <= 0 || params.ReferenceProteinPct <= 0 {
		return 0
	}

	return dailyFeedKg * params.ReferenceTANFactorAt45Pct * (proteinPercent / params.ReferenceProteinPct)
}

const minFCRGainRatio = 0.005

const (
	nurseryMinWeightGrams = 5.0
	nurseryMaxWeightGrams = 150.0
	nurseryMinFCR         = 0.70
)

// effectiveFCR retorna o FCR esperado por faixa de peso: 0.70 na recria inicial (<= 5 g),
// interpolado linearmente até baseFCR (1.20) em 150 g (engorda).
func effectiveFCR(avgWeightGrams, baseFCR float64) float64 {
	if baseFCR <= 0 {
		return 0
	}
	if baseFCR <= nurseryMinFCR || avgWeightGrams >= nurseryMaxWeightGrams {
		return baseFCR
	}
	if avgWeightGrams <= nurseryMinWeightGrams {
		return nurseryMinFCR
	}
	progress := (avgWeightGrams - nurseryMinWeightGrams) / (nurseryMaxWeightGrams - nurseryMinWeightGrams)
	return nurseryMinFCR + progress*(baseFCR-nurseryMinFCR)
}

func CalculateFCR(cumulativeFeedKg, initialBiomassKg, currentBiomassKg float64) float64 {
	gain := currentBiomassKg - initialBiomassKg
	minMeaningfulGain := initialBiomassKg * minFCRGainRatio
	if cumulativeFeedKg <= 0 || gain <= 0 || gain < minMeaningfulGain {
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

type SimulationState struct {
	InitialFishCount    int
	LivingFishCount     int
	AvgWeightGrams      float64
	InitialBiomassKg    float64
	BiomassKg           float64
	SurvivalPct         float64
	CumulativeFeedKg    float64
	Fcr                 float64
	OdMgL               float64
	OdSatPct            float64
	TempC               float64
	TargetTempC         float64
	Ph                  float64
	AlkalinityMgLCaCO3  float64
	TanMgL              float64
	Nh3MgL              float64
	No2MgL              float64
	Co2MgL              float64
	AerationActive      bool
	RecirculationActive bool
	BiofilterEfficiency float64
	UneatenFeedKg       float64
	GutFeedKg           float64
	SdaPoolKg           float64
	TanPoolKg           float64
	mortalityRemainder  float64
}

func NewInitialState(input RunInput) SimulationState {
	initialBiomass := CalculateBiomassKg(input.FishCount, input.AvgWeightGrams)

	tempC := input.WaterTempCelsius
	if tempC <= 0 {
		tempC = 27.0
	}

	ph := input.PH
	if ph <= 0 {
		ph = 7.2
	}

	alkalinity := input.AlkalinityMgLCaCO3
	if alkalinity <= 0 {
		alkalinity = 90.0
	}

	odSat := CalculateSaturationODMgL(tempC)
	initialOD := odSat * 0.90 // começa a 90% da saturação

	initialTanMgL, initialNo2MgL, initialNh3MgL := calculateInitialNitrogenBaseline(
		input,
		initialBiomass,
		tempC,
		ph,
	)

	return SimulationState{
		InitialFishCount:    input.FishCount,
		LivingFishCount:     input.FishCount,
		AvgWeightGrams:      input.AvgWeightGrams,
		InitialBiomassKg:    initialBiomass,
		BiomassKg:           initialBiomass,
		SurvivalPct:         100.0,
		OdMgL:               initialOD,
		OdSatPct:            90.0,
		TempC:               tempC,
		TargetTempC:         tempC,
		Ph:                  ph,
		AlkalinityMgLCaCO3:  alkalinity,
		TanMgL:              initialTanMgL,
		Nh3MgL:              initialNh3MgL,
		No2MgL:              initialNo2MgL,
		Co2MgL:              2.0,
		AerationActive:      true,
		RecirculationActive: true,
		BiofilterEfficiency: 1.0,
	}
}

func calculateInitialNitrogenBaseline(input RunInput, initialBiomassKg, tempC, ph float64) (tanMgL, no2MgL, nh3MgL float64) {
	params := DefaultBiologyParams()
	volM3 := effectiveSystemVolumeM3(input)
	volL := volM3 * 1000.0
	if volL <= 0 {
		return 0, 0, 0
	}

	dailyFeedKg := CalculateDailyFeedAmountKg(initialBiomassKg, input.DailyFeedRatePercent)
	tanBasalKgMin := (CalculateTANProductionKgDay(dailyFeedKg, input.ProteinPercent, params) / 1440.0) * params.BasalTANFraction
	tanAddedMgL := (tanBasalKgMin * 1e6) / volL

	biofilterPassRate := (input.RecirculationFlowM3h / 60.0) / volM3
	freshRateMin := (input.FreshWaterFlowM3h / 60.0) / volM3
	tanRemovalRate := math.Min(biofilterPassRate, 0.90) + freshRateMin
	if tanRemovalRate <= 0 || tanAddedMgL <= 0 {
		return 0, 0, 0
	}

	tanMgL = tanAddedMgL / tanRemovalRate
	tanOxidizedMgL := tanMgL * math.Min(biofilterPassRate, 0.90)
	no2RemovalRate := math.Min(biofilterPassRate*1.2, 0.95) + freshRateMin
	if no2RemovalRate > 0 {
		no2MgL = tanOxidizedMgL / no2RemovalRate
	}
	nh3MgL = CalculateNH3MgL(tanMgL, ph, tempC)
	return tanMgL, no2MgL, nh3MgL
}

type minuteContext struct {
	volM3          float64
	volL           float64
	freshRateMin   float64
	dailyFeedKg    float64
	sdaProcessedKg float64
	tanProcessedKg float64
	uneatenDecayKg float64
	tanOxidizedMgL float64
	o2FishKg       float64
}

type MealStepOutcome struct {
	Triggered      bool
	Cancelled      bool
	MinuteOfDay    int
	PlannedFeedKg  float64
	IngestedKg     float64
	UneatenFeedKg  float64
	OdMgL          float64
	HypoxiaSkipped bool
}

func StepMinute(state SimulationState, input RunInput, params BiologyParams, simulatedMinute int, extraFeedKg float64) SimulationState {
	nextState, _ := StepMinuteWithMealControl(state, input, params, simulatedMinute, extraFeedKg, false)
	return nextState
}

func StepMinuteWithMealControl(state SimulationState, input RunInput, params BiologyParams, simulatedMinute int, extraFeedKg float64, suppressScheduledMeal bool) (SimulationState, MealStepOutcome) {
	state = stepTemperature(state, input)

	volM3 := effectiveSystemVolumeM3(input)
	mc := minuteContext{
		volM3:        volM3,
		volL:         volM3 * 1000.0,
		freshRateMin: (input.FreshWaterFlowM3h / 60.0) / volM3,
	}

	var outcome MealStepOutcome
	state, mc, outcome = stepFeedingAndGrowth(state, input, params, simulatedMinute, extraFeedKg, suppressScheduledMeal, mc)
	state, mc = stepNitrogenCycle(state, input, params, mc)
	state, mc = stepDissolvedOxygen(state, input, params, mc)
	state = stepCO2AndPH(state, input, mc)
	return stepMortalityAndMetrics(state), outcome
}

const (
	waterDensityKgM3       = 1000.0
	waterSpecificHeatJ     = 4184.0
	masonryTankDepthM      = 1.2
	masonryOverallU        = 3.0
	activeThermalMaxWPerM3 = 500.0
	activeThermalKp        = 0.5
	tickDurationSeconds    = 60.0
)

func effectiveTargetTempC(state SimulationState) float64 {
	if state.TargetTempC > 0 {
		return state.TargetTempC
	}
	return state.TempC
}

func stepTemperature(state SimulationState, input RunInput) SimulationState {
	target := effectiveTargetTempC(state)
	diff := target - state.TempC
	if math.Abs(diff) < 1e-9 {
		return state
	}

	volM3 := input.TankVolumeM3
	if volM3 <= 0 {
		volM3 = effectiveSystemVolumeM3(input)
	}

	heatCapacityJPerC := (volM3 * waterDensityKgM3) * waterSpecificHeatJ
	exchangeAreaM2 := (volM3 / masonryTankDepthM) + 4.0*math.Sqrt(volM3*masonryTankDepthM)

	qPassiveW := masonryOverallU * exchangeAreaM2 * diff
	pMaxW := activeThermalMaxWPerM3 * volM3
	qActiveW := math.Max(-pMaxW, math.Min(pMaxW, activeThermalKp*pMaxW*diff))

	state.TempC += ((qPassiveW + qActiveW) * tickDurationSeconds) / heatCapacityJPerC
	return state
}

func effectiveSystemVolumeM3(input RunInput) float64 {
	if input.TotalSystemVolumeM3 > 0 {
		return input.TotalSystemVolumeM3
	}
	if input.TankVolumeM3 > 0 {
		return input.TankVolumeM3
	}
	return 1.0
}

func stepFeedingAndGrowth(state SimulationState, input RunInput, params BiologyParams, simulatedMinute int, extraFeedKg float64, suppressScheduledMeal bool, mc minuteContext) (SimulationState, minuteContext, MealStepOutcome) {
	dailyFeedKg := CalculateDailyFeedAmountKg(state.BiomassKg, input.DailyFeedRatePercent)
	mealMinutes := ResolveMealMinutes(input.FeedMealsPerDay, input.MealMinutesOfDay)

	var outcome MealStepOutcome
	mealFeedKg := 0.0
	if isMealMinute(simulatedMinute, mealMinutes) {
		plannedFeedKg := 0.0
		if dailyFeedKg > 0 {
			plannedFeedKg = dailyFeedKg / float64(len(mealMinutes))
		}
		outcome = MealStepOutcome{
			Triggered:     true,
			Cancelled:     suppressScheduledMeal,
			MinuteOfDay:   ((simulatedMinute % 1440) + 1440) % 1440,
			PlannedFeedKg: plannedFeedKg,
			OdMgL:         state.OdMgL,
		}
		if !suppressScheduledMeal && plannedFeedKg > 0 {
			mealFeedKg = plannedFeedKg
			if state.OdMgL < 3.0 {
				// Em hipóxia, o peixe para de comer e a ração ofertada vira sobra imediata
				state.UneatenFeedKg += mealFeedKg
				outcome.HypoxiaSkipped = true
				outcome.UneatenFeedKg = mealFeedKg
			} else {
				state.GutFeedKg += mealFeedKg
				outcome.IngestedKg = mealFeedKg
			}
		}
	}
	state.UneatenFeedKg += extraFeedKg
	state.CumulativeFeedKg += mealFeedKg + extraFeedKg

	var sdaProcessedKg, tanProcessedKg float64
	state, sdaProcessedKg, tanProcessedKg = advanceDigestionPools(state, params)

	tempFactor := 1.0
	if state.TempC < 26.0 || state.TempC > 30.0 {
		tempFactor = math.Max(0.2, 1.0-0.1*math.Abs(state.TempC-28.0))
	}
	odFactor := 1.0
	if state.OdMgL < 3.0 {
		odFactor = 0.0
	} else if state.OdMgL < 5.0 {
		odFactor = 0.5
	}
	if fcr := effectiveFCR(state.AvgWeightGrams, params.BaseFCR); dailyFeedKg > 0 && fcr > 0 {
		rDay := (input.DailyFeedRatePercent / 100.0) / fcr
		growthFeedFraction := sdaProcessedKg / dailyFeedKg
		state.AvgWeightGrams *= 1.0 + rDay*growthFeedFraction*tempFactor*odFactor
	}

	// Decomposição de 1ª ordem da ração não consumida (gera DBO e TAN ao longo de horas)
	decayRate := params.UneatenDecayRatePerMin
	if decayRate <= 0 {
		decayRate = 0.0012
	}
	uneatenDecayKg := state.UneatenFeedKg * (decayRate * q10TempFactor(state.TempC))
	state.UneatenFeedKg -= uneatenDecayKg

	mc.dailyFeedKg = dailyFeedKg
	mc.sdaProcessedKg = sdaProcessedKg
	mc.tanProcessedKg = tanProcessedKg
	mc.uneatenDecayKg = uneatenDecayKg
	return state, mc, outcome
}

func odBioFactor(odMgL float64) float64 {
	if odMgL >= 4.0 {
		return 1.0
	}
	if odMgL >= 1.5 {
		return 0.25 + ((odMgL-1.5)/(4.0-1.5))*(1.0-0.25)
	}
	if odMgL <= 0 {
		return 0.05
	}
	return 0.05 + (odMgL/1.5)*(0.25-0.05)
}

func tempBioFactor(tempC float64) float64 {
	if tempC >= 25.0 && tempC <= 32.0 {
		return 1.0
	}
	if tempC >= 10.0 && tempC < 25.0 {
		return 0.20 + ((tempC-10.0)/(25.0-10.0))*(1.0-0.20)
	}
	if tempC > 32.0 && tempC <= 38.0 {
		return 1.0 - ((tempC-32.0)/(38.0-32.0))*(1.0-0.20)
	}
	return 0.20
}

func stepNitrogenCycle(state SimulationState, input RunInput, params BiologyParams, mc minuteContext) (SimulationState, minuteContext) {
	tanBasalKgMin := (CalculateTANProductionKgDay(mc.dailyFeedKg, input.ProteinPercent, params) / 1440.0) * params.BasalTANFraction
	tanPostPrandialKgMin := CalculateTANProductionKgDay(mc.tanProcessedKg, input.ProteinPercent, params) * (1.0 - params.BasalTANFraction)
	tanUneatenKgMin := CalculateTANProductionKgDay(mc.uneatenDecayKg*1440.0, input.ProteinPercent, params) / 1440.0
	tanProdKgMin := tanBasalKgMin + tanPostPrandialKgMin + tanUneatenKgMin
	tanAddedMgL := (tanProdKgMin * 1e6) / mc.volL

	odFactor := odBioFactor(state.OdMgL)
	tempFactor := tempBioFactor(state.TempC)
	aobEff := state.BiofilterEfficiency * odFactor * tempFactor
	nobEff := aobEff
	if odFactor < 0.80 || tempFactor < 0.80 || state.UneatenFeedKg > 0 {
		nobEff *= 0.65
	}

	aobPassRate := 0.0
	nobPassRate := 0.0
	if state.RecirculationActive {
		hydraulicRate := (input.RecirculationFlowM3h / 60.0) / mc.volM3
		aobPassRate = hydraulicRate * aobEff
		nobPassRate = hydraulicRate * nobEff
	}

	tanOxidizedMgL := state.TanMgL * math.Min(aobPassRate, 0.90)
	state.TanMgL = math.Max(0, state.TanMgL+tanAddedMgL-tanOxidizedMgL-state.TanMgL*mc.freshRateMin)

	no2OxidizedMgL := state.No2MgL * math.Min(nobPassRate*1.2, 0.95)
	state.No2MgL = math.Max(0, state.No2MgL+tanOxidizedMgL-no2OxidizedMgL-state.No2MgL*mc.freshRateMin)

	state.Nh3MgL = CalculateNH3MgL(state.TanMgL, state.Ph, state.TempC)
	mc.tanOxidizedMgL = tanOxidizedMgL
	return state, mc
}

func stepDissolvedOxygen(state SimulationState, input RunInput, params BiologyParams, mc minuteContext) (SimulationState, minuteContext) {
	odSat := CalculateSaturationODMgL(state.TempC)
	o2BasalKg := (mc.dailyFeedKg / 1440.0) * params.BasalO2Fraction * params.FishO2ConsumptionKgPerKgFeed
	o2SdaKg := mc.sdaProcessedKg * (1.0 - params.BasalO2Fraction) * params.FishO2ConsumptionKgPerKgFeed
	o2FishKg := o2BasalKg + o2SdaKg
	o2BiofilterKg := ((mc.tanOxidizedMgL * mc.volL) / 1e6) * params.BiofilterO2PerKgTAN
	o2BodKg := mc.uneatenDecayKg * 1.0
	o2ConsumedMgL := ((o2FishKg + o2BiofilterKg + o2BodKg) * 1e6) / mc.volL

	o2AerationMgL := 0.0
	if state.AerationActive {
		o2AerationMgL = 0.25 * input.AerationCapacity * (odSat - state.OdMgL)
	}
	o2FreshMgL := mc.freshRateMin * (odSat - state.OdMgL)

	state.OdMgL = math.Max(0, math.Min(odSat, state.OdMgL-o2ConsumedMgL+o2AerationMgL+o2FreshMgL))
	if odSat > 0 {
		state.OdSatPct = (state.OdMgL / odSat) * 100.0
	}
	mc.o2FishKg = o2FishKg
	return state, mc
}

func stepCO2AndPH(state SimulationState, input RunInput, mc minuteContext) SimulationState {
	o2FishMgL := (mc.o2FishKg * 1e6) / mc.volL
	co2ProducedMgL := o2FishMgL * 1.24
	degasRate := mc.freshRateMin
	if state.AerationActive {
		degasRate += 0.20 * input.AerationCapacity
	}
	if state.RecirculationActive {
		degasRate += 0.05
	}
	state.Co2MgL = math.Max(0.5, state.Co2MgL+co2ProducedMgL-degasRate*(state.Co2MgL-2.0))

	basePH := input.PH
	if basePH <= 0 {
		basePH = 7.2
	}
	alkFactor := math.Max(state.AlkalinityMgLCaCO3/50.0, 0.5)
	targetPH := basePH - 0.02*(state.Co2MgL-2.0)/alkFactor
	state.Ph = math.Max(5.5, math.Min(9.0, targetPH))
	return state
}

func stepMortalityAndMetrics(state SimulationState) SimulationState {
	mortRate := 0.0

	switch {
	case state.OdMgL < 1.5:
		mortRate += 0.005 // hipóxia letal aguda (~26%/h)
	case state.OdMgL < 3.0:
		mortRate += 0.0001 // hipóxia crônica leve (~0.6%/h)
	}

	switch {
	case state.Nh3MgL > 0.80:
		mortRate += 0.002 // toxicidade aguda próxima ao LC50 (~11.3%/h)
	case state.Nh3MgL > 0.20:
		mortRate += 0.0003 // toxicidade moderada (~1.8%/h)
	case state.Nh3MgL > 0.02:
		mortRate += 0.00005 // estresse crônico (~0.3%/h)
	}

	switch {
	case state.No2MgL > 10.0:
		mortRate += 0.0005 // toxicidade aguda (~3.0%/h)
	case state.No2MgL > 2.0:
		mortRate += 0.00005 // estresse crônico (~0.3%/h)
	}

	if mortRate > 0 && state.LivingFishCount > 0 {
		state.mortalityRemainder += float64(state.LivingFishCount) * mortRate
		deaths := int(state.mortalityRemainder)
		if deaths > state.LivingFishCount {
			deaths = state.LivingFishCount
		}
		if deaths > 0 {
			state.LivingFishCount -= deaths
			state.mortalityRemainder -= float64(deaths)
		}
	}

	state.BiomassKg = CalculateBiomassKg(state.LivingFishCount, state.AvgWeightGrams)
	if state.InitialFishCount > 0 {
		state.SurvivalPct = (float64(state.LivingFishCount) / float64(state.InitialFishCount)) * 100.0
	}
	state.Fcr = CalculateFCR(state.CumulativeFeedKg, state.InitialBiomassKg, state.BiomassKg)
	return state
}

const (
	defaultMealWindowStartMin = 420  // 07h00
	defaultMealWindowEndMin   = 1140 // 19h00
	defaultSingleMealMin      = 720  // 12h00
)

// ResolveMealMinutes retorna os minutos do dia (0..1439) em que os tratos ocorrem.
// Quando customMinutes contém ao menos um minuto válido, ele prevalece sobre feedMealsPerDay.
func ResolveMealMinutes(feedMealsPerDay int, customMinutes []int) []int {
	if len(customMinutes) > 0 {
		seen := make(map[int]struct{}, len(customMinutes))
		resolved := make([]int, 0, len(customMinutes))
		for _, m := range customMinutes {
			if m < 0 || m >= 1440 {
				continue
			}
			if _, ok := seen[m]; ok {
				continue
			}
			seen[m] = struct{}{}
			resolved = append(resolved, m)
		}
		if len(resolved) > 0 {
			sort.Ints(resolved)
			return resolved
		}
	}

	meals := feedMealsPerDay
	if meals <= 0 {
		meals = 1
	}
	if meals == 1 {
		return []int{defaultSingleMealMin}
	}

	span := defaultMealWindowEndMin - defaultMealWindowStartMin
	resolved := make([]int, meals)
	for i := 0; i < meals; i++ {
		resolved[i] = defaultMealWindowStartMin + (i*span)/(meals-1)
	}
	return resolved
}

// NextScheduledMeal retorna o próximo minuto simulado (>= fromMinute) que corresponde a um trato agendado.
func NextScheduledMeal(fromMinute int, durationMinutes int, mealMinutes []int) (nextMinute int, minuteOfDay int, ok bool) {
	if len(mealMinutes) == 0 || durationMinutes < 1 {
		return 0, 0, false
	}
	start := fromMinute
	if start < 1 {
		start = 1
	}
	for m := start; m <= durationMinutes; m++ {
		if isMealMinute(m, mealMinutes) {
			return m, ((m % 1440) + 1440) % 1440, true
		}
	}
	return 0, 0, false
}

func isMealMinute(simulatedMinute int, mealMinutes []int) bool {
	minuteOfDay := ((simulatedMinute % 1440) + 1440) % 1440
	for _, m := range mealMinutes {
		if m == minuteOfDay {
			return true
		}
	}
	return false
}

func q10TempFactor(tempC float64) float64 {
	return math.Max(0.3, math.Min(1.5, math.Pow(2.0, (tempC-28.0)/10.0)))
}

func advanceDigestionPools(state SimulationState, params BiologyParams) (SimulationState, float64, float64) {
	digestionTempFactor := q10TempFactor(state.TempC)
	k1Eff := params.GutEmptyingRatePerMin * digestionTempFactor
	k2O2Eff := params.SdaAssimilationRatePerMin * digestionTempFactor
	k2TanEff := params.TanExcretionRatePerMin * digestionTempFactor

	emptiedKg := state.GutFeedKg * (1.0 - math.Exp(-k1Eff))
	state.GutFeedKg -= emptiedKg

	// Visões paralelas da mesma ração digerida (sem dividir ao meio)
	state.SdaPoolKg += emptiedKg
	state.TanPoolKg += emptiedKg

	sdaProcessedKg := state.SdaPoolKg * (1.0 - math.Exp(-k2O2Eff))
	state.SdaPoolKg -= sdaProcessedKg

	tanProcessedKg := state.TanPoolKg * (1.0 - math.Exp(-k2TanEff))
	state.TanPoolKg -= tanProcessedKg

	return state, sdaProcessedKg, tanProcessedKg
}
