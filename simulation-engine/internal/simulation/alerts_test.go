package simulation

import "testing"

func TestAlertEvaluator_ThresholdsAndRapidDODrop(t *testing.T) {
	ev := NewAlertEvaluator()

	// Simula 5 minutos com OD caindo de 6.5 para 4.5 (queda de 2.0 mg/L -> RapidDODrop + DOBelowOptimal)
	ev.Evaluate("run-1", 1, SimulationState{OdMgL: 6.5, OdSatPct: 80, Ph: 7.2})
	alerts := ev.Evaluate("run-1", 5, SimulationState{
		OdMgL:    4.5,
		OdSatPct: 55,
		Nh3MgL:   0.025,
		No2MgL:   2.2,
		Co2MgL:   16.0,
	})

	found := map[string]string{}
	for _, a := range alerts {
		found[a.AlertType] = a.Severity
	}

	if found["DOBelowOptimal"] != "WARNING" {
		t.Fatalf("expected DOBelowOptimal WARNING, got %+v", found)
	}
	if found["RapidDODrop"] == "" {
		t.Fatalf("expected RapidDODrop alert, got %+v", found)
	}
	if found["NH3ToxicSpike"] != "CRITICAL" {
		t.Fatalf("expected NH3ToxicSpike CRITICAL, got %+v", found)
	}
	if found["NitriteToxicLevel"] != "CRITICAL" {
		t.Fatalf("expected NitriteToxicLevel CRITICAL, got %+v", found)
	}
	if found["CO2Critical"] != "CRITICAL" {
		t.Fatalf("expected CO2Critical CRITICAL, got %+v", found)
	}
}

func TestAlertEvaluator_CriticalDOAndWarningThresholds(t *testing.T) {
	ev := NewAlertEvaluator()

	// Valores normais não devem disparar alertas
	if alerts := ev.Evaluate("run-2", 1, SimulationState{
		OdMgL:    6.5,
		OdSatPct: 80,
		Nh3MgL:   0.01,
		No2MgL:   0.2,
		Co2MgL:   5.0,
	}); len(alerts) != 0 {
		t.Fatalf("expected no alerts for normal state, got %+v", alerts)
	}

	// Testa limiares restantes: DOBelowCriticalThreshold, NitriteElevated, CO2AccumulationWarning
	alerts := ev.Evaluate("run-2", 2, SimulationState{
		OdMgL:    2.8,
		OdSatPct: 35,
		No2MgL:   1.0,
		Co2MgL:   12.0,
	})

	found := map[string]string{}
	for _, a := range alerts {
		found[a.AlertType] = a.Severity
	}

	if found["DOBelowCriticalThreshold"] != "CRITICAL" {
		t.Fatalf("expected DOBelowCriticalThreshold CRITICAL, got %+v", found)
	}
	if _, hasOptimal := found["DOBelowOptimal"]; hasOptimal {
		t.Fatalf("did not expect DOBelowOptimal when OD is already CRITICAL, got %+v", found)
	}
	if found["NitriteElevated"] != "WARNING" {
		t.Fatalf("expected NitriteElevated WARNING, got %+v", found)
	}
	if found["CO2AccumulationWarning"] != "WARNING" {
		t.Fatalf("expected CO2AccumulationWarning WARNING, got %+v", found)
	}
}
