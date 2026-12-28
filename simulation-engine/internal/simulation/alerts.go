package simulation

import "fmt"

const (
	doWindowSize      = 10
	rapidDODropMgL    = 1.5
	doOptimalMinMgL   = 5.0
	doCriticalMinMgL  = 3.0
	doCriticalSatPct  = 40.0
	nh3CriticalMaxMgL = 0.02
	no2ElevatedMaxMgL = 0.5
	no2CriticalMaxMgL = 2.0
	co2WarningMaxMgL  = 10.0
	co2CriticalMaxMgL = 15.0
)

type AlertEvaluator struct {
	odWindow []float64
}

func NewAlertEvaluator() *AlertEvaluator {
	return &AlertEvaluator{
		odWindow: make([]float64, 0, doWindowSize),
	}
}

func (e *AlertEvaluator) Evaluate(runID string, minute int, state SimulationState) []AlertData {
	var alerts []AlertData

	if alert, ok := e.evaluateRapidDODrop(runID, minute, state.OdMgL); ok {
		alerts = append(alerts, alert)
	}
	if alert, ok := evaluateDO(runID, minute, state); ok {
		alerts = append(alerts, alert)
	}
	if alert, ok := evaluateNH3(runID, minute, state.Nh3MgL); ok {
		alerts = append(alerts, alert)
	}
	if alert, ok := evaluateNitrite(runID, minute, state.No2MgL); ok {
		alerts = append(alerts, alert)
	}
	if alert, ok := evaluateCO2(runID, minute, state.Co2MgL); ok {
		alerts = append(alerts, alert)
	}

	return alerts
}

func (e *AlertEvaluator) evaluateRapidDODrop(runID string, minute int, odMgL float64) (AlertData, bool) {
	defer e.recordODSample(odMgL)

	if len(e.odWindow) == 0 {
		return AlertData{}, false
	}

	maxOD := e.odWindow[0]
	for _, od := range e.odWindow[1:] {
		if od > maxOD {
			maxOD = od
		}
	}

	drop := maxOD - odMgL
	if drop < rapidDODropMgL {
		return AlertData{}, false
	}

	return AlertData{
		RunID:           runID,
		SimulatedMinute: minute,
		Severity:        "WARNING",
		AlertType:       "RapidDODrop",
		Metric:          "odMgL",
		Value:           drop,
		Threshold:       rapidDODropMgL,
		Message:         fmt.Sprintf("Queda brusca de OD: %.2f mg/L na janela recente", drop),
	}, true
}

func (e *AlertEvaluator) recordODSample(odMgL float64) {
	e.odWindow = append(e.odWindow, odMgL)
	if len(e.odWindow) > doWindowSize {
		e.odWindow = e.odWindow[1:]
	}
}

func evaluateDO(runID string, minute int, state SimulationState) (AlertData, bool) {
	if state.OdMgL < doCriticalMinMgL || state.OdSatPct < doCriticalSatPct {
		return AlertData{
			RunID:           runID,
			SimulatedMinute: minute,
			Severity:        "CRITICAL",
			AlertType:       "DOBelowCriticalThreshold",
			Metric:          "odMgL",
			Value:           state.OdMgL,
			Threshold:       doCriticalMinMgL,
			Message:         fmt.Sprintf("OD crítico: %.2f mg/L (%.1f%% saturação)", state.OdMgL, state.OdSatPct),
		}, true
	}
	if state.OdMgL < doOptimalMinMgL {
		return AlertData{
			RunID:           runID,
			SimulatedMinute: minute,
			Severity:        "WARNING",
			AlertType:       "DOBelowOptimal",
			Metric:          "odMgL",
			Value:           state.OdMgL,
			Threshold:       doOptimalMinMgL,
			Message:         fmt.Sprintf("OD abaixo da faixa ótima: %.2f mg/L", state.OdMgL),
		}, true
	}
	return AlertData{}, false
}

func evaluateNH3(runID string, minute int, nh3MgL float64) (AlertData, bool) {
	if nh3MgL <= nh3CriticalMaxMgL {
		return AlertData{}, false
	}
	return AlertData{
		RunID:           runID,
		SimulatedMinute: minute,
		Severity:        "CRITICAL",
		AlertType:       "NH3ToxicSpike",
		Metric:          "nh3MgL",
		Value:           nh3MgL,
		Threshold:       nh3CriticalMaxMgL,
		Message:         fmt.Sprintf("Pico tóxico de NH3: %.4f mg/L", nh3MgL),
	}, true
}

func evaluateNitrite(runID string, minute int, no2MgL float64) (AlertData, bool) {
	if no2MgL > no2CriticalMaxMgL {
		return AlertData{
			RunID:           runID,
			SimulatedMinute: minute,
			Severity:        "CRITICAL",
			AlertType:       "NitriteToxicLevel",
			Metric:          "no2MgL",
			Value:           no2MgL,
			Threshold:       no2CriticalMaxMgL,
			Message:         fmt.Sprintf("Nitrito em nível tóxico: %.2f mg/L", no2MgL),
		}, true
	}
	if no2MgL > no2ElevatedMaxMgL {
		return AlertData{
			RunID:           runID,
			SimulatedMinute: minute,
			Severity:        "WARNING",
			AlertType:       "NitriteElevated",
			Metric:          "no2MgL",
			Value:           no2MgL,
			Threshold:       no2ElevatedMaxMgL,
			Message:         fmt.Sprintf("Nitrito elevado: %.2f mg/L", no2MgL),
		}, true
	}
	return AlertData{}, false
}

func evaluateCO2(runID string, minute int, co2MgL float64) (AlertData, bool) {
	if co2MgL > co2CriticalMaxMgL {
		return AlertData{
			RunID:           runID,
			SimulatedMinute: minute,
			Severity:        "CRITICAL",
			AlertType:       "CO2Critical",
			Metric:          "co2MgL",
			Value:           co2MgL,
			Threshold:       co2CriticalMaxMgL,
			Message:         fmt.Sprintf("CO2 em nível crítico: %.2f mg/L", co2MgL),
		}, true
	}
	if co2MgL > co2WarningMaxMgL {
		return AlertData{
			RunID:           runID,
			SimulatedMinute: minute,
			Severity:        "WARNING",
			AlertType:       "CO2AccumulationWarning",
			Metric:          "co2MgL",
			Value:           co2MgL,
			Threshold:       co2WarningMaxMgL,
			Message:         fmt.Sprintf("Acúmulo de CO2: %.2f mg/L", co2MgL),
		}, true
	}
	return AlertData{}, false
}
