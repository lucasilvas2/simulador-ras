package simulation

import "testing"

func TestFaultTracker_ScheduledAndLiveInterventions(t *testing.T) {
	ft := NewFaultTracker([]ScheduledFaultInput{
		{FaultEventID: "f1", Type: "AERATION_OFF", StartMinute: 10, DurationMinutes: 5},
		{FaultEventID: "f2", Type: "OVERFEEDING", StartMinute: 20, DurationMinutes: 1, Params: map[string]any{"extraFeedKg": 2.5}},
	})

	state := SimulationState{AerationActive: true, BiofilterEfficiency: 1.0, TempC: 27.0}

	// Minuto 10: inicia f1
	state, _, events := ft.AdvanceMinute(10, state)
	if state.AerationActive {
		t.Fatal("expected aeration off at minute 10")
	}
	if len(events) != 1 || events[0].Kind != "FAULT_STARTED" {
		t.Fatalf("expected FAULT_STARTED, got %+v", events)
	}

	// RESTORE_AERATION no minuto 12
	id := "f1"
	state, ev := ft.ApplyIntervention(12, state, RunCommand{Kind: "INTERVENE", Action: "RESTORE_AERATION", TargetEventID: &id})
	if !state.AerationActive || ev.Status != "APPLIED" {
		t.Fatalf("expected aeration restored and APPLIED, got active=%v ev=%+v", state.AerationActive, ev)
	}

	// CANCEL_SCHEDULED para f2 no minuto 15 -> APPLIED
	f2ID := "f2"
	_, cancelEv := ft.ApplyIntervention(15, state, RunCommand{Kind: "INTERVENE", Action: "CANCEL_SCHEDULED", TargetEventID: &f2ID})
	if cancelEv.Status != "APPLIED" {
		t.Fatalf("expected CANCEL_SCHEDULED APPLIED, got %+v", cancelEv)
	}

	// CANCEL_SCHEDULED para f1 (já iniciada/encerrada) -> REJECTED
	_, rejectEv := ft.ApplyIntervention(16, state, RunCommand{Kind: "INTERVENE", Action: "CANCEL_SCHEDULED", TargetEventID: &id})
	if rejectEv.Status != "REJECTED" {
		t.Fatalf("expected CANCEL_SCHEDULED REJECTED, got %+v", rejectEv)
	}
}

func TestFaultTracker_InjectAerationOffRespectsDurationMinutes(t *testing.T) {
	ft := NewFaultTracker(nil)
	state := SimulationState{AerationActive: true, BiofilterEfficiency: 1.0, TempC: 27.0}

	state, ev := ft.ApplyIntervention(5, state, RunCommand{
		Kind:      "INTERVENE",
		Action:    "INJECT",
		EventType: "AERATION_OFF",
		Params:    map[string]any{"durationMinutes": float64(10)},
	})
	if state.AerationActive {
		t.Fatal("expected aeration off immediately after INJECT")
	}
	if ev.Status != "APPLIED" || ev.Kind != "FAULT_STARTED" || ev.Action != "AERATION_OFF" {
		t.Fatalf("expected FAULT_STARTED/AERATION_OFF APPLIED, got %+v", ev)
	}
	if ev.Details["durationMinutes"] != float64(10) {
		t.Fatalf("expected durationMinutes=10 in details, got %+v", ev.Details)
	}
	if ev.TargetEventID != nil {
		t.Fatalf("expected nil TargetEventID for INJECT (DB uuid column), got %v", *ev.TargetEventID)
	}

	// Minuto 14: ainda dentro dos 10 min (5..14)
	state, _, events := ft.AdvanceMinute(14, state)
	if state.AerationActive || len(events) != 0 {
		t.Fatalf("expected aeration still off at minute 14, active=%v events=%+v", state.AerationActive, events)
	}

	// Minuto 15 (5 + 10): deve religar automaticamente e emitir FAULT_ENDED
	state, _, events = ft.AdvanceMinute(15, state)
	if !state.AerationActive {
		t.Fatal("expected aeration restored at minute 15")
	}
	if len(events) != 1 || events[0].Kind != "FAULT_ENDED" || events[0].Action != "AERATION_OFF" {
		t.Fatalf("expected FAULT_ENDED/AERATION_OFF at minute 15, got %+v", events)
	}
	if events[0].TargetEventID != nil {
		t.Fatalf("expected nil TargetEventID on FAULT_ENDED for INJECT, got %v", *events[0].TargetEventID)
	}
}

func TestFaultTracker_TempChangeUpdatesTargetAndRevertsGradually(t *testing.T) {
	ft := NewFaultTracker([]ScheduledFaultInput{
		{
			FaultEventID:    "temp-1",
			Type:            "TEMP_CHANGE",
			StartMinute:     10,
			DurationMinutes: 5,
			Params:          map[string]any{"targetTempCelsius": 18.0},
		},
	})

	state := SimulationState{AerationActive: true, BiofilterEfficiency: 1.0, TempC: 28.0, TargetTempC: 28.0}

	// Minuto 10: altera apenas TargetTempC, sem salto em TempC
	state, _, events := ft.AdvanceMinute(10, state)
	if len(events) != 1 || events[0].Kind != "FAULT_STARTED" {
		t.Fatalf("expected FAULT_STARTED, got %+v", events)
	}
	if state.TargetTempC != 18.0 {
		t.Fatalf("expected TargetTempC=18.0, got %v", state.TargetTempC)
	}
	if state.TempC != 28.0 {
		t.Fatalf("expected TempC to remain 28.0 immediately on fault start, got %v", state.TempC)
	}

	// Simula queda parcial antes do fim da falha
	state.TempC = 27.9

	// Minuto 15 (10 + 5): encerra falha e restaura TargetTempC para 28.0 (não salta TempC)
	state, _, events = ft.AdvanceMinute(15, state)
	if len(events) != 1 || events[0].Kind != "FAULT_ENDED" {
		t.Fatalf("expected FAULT_ENDED, got %+v", events)
	}
	if state.TargetTempC != 28.0 {
		t.Fatalf("expected TargetTempC restored to 28.0, got %v", state.TargetTempC)
	}
	if state.TempC != 27.9 {
		t.Fatalf("expected TempC to stay 27.9 for gradual recovery, got %v", state.TempC)
	}
}

func TestFaultTracker_AdjustTempEndsActiveTempChangeFault(t *testing.T) {
	ft := NewFaultTracker([]ScheduledFaultInput{
		{
			FaultEventID:    "temp-1",
			Type:            "TEMP_CHANGE",
			StartMinute:     10,
			DurationMinutes: 10,
			Params:          map[string]any{"targetTempCelsius": 18.0},
		},
	})

	state := SimulationState{AerationActive: true, BiofilterEfficiency: 1.0, TempC: 28.0, TargetTempC: 28.0}
	state, _, _ = ft.AdvanceMinute(10, state)

	// Operador intervém manualmente no minuto 12
	state, ev := ft.ApplyIntervention(12, state, RunCommand{
		Kind:   "INTERVENE",
		Action: "ADJUST_TEMP",
		Params: map[string]any{"targetTempCelsius": 26.0},
	})
	if ev.Status != "APPLIED" || state.TargetTempC != 26.0 || state.TempC != 28.0 {
		t.Fatalf("unexpected state/event after ADJUST_TEMP: state=%+v ev=%+v", state, ev)
	}

	// No minuto 20 (quando a falha antiga expiraria), TargetTempC deve permanecer 26.0
	state, _, events := ft.AdvanceMinute(20, state)
	if len(events) != 0 {
		t.Fatalf("expected no FAULT_ENDED after manual override, got %+v", events)
	}
	if state.TargetTempC != 26.0 {
		t.Fatalf("expected TargetTempC to remain 26.0, got %v", state.TargetTempC)
	}
}

func TestFaultTracker_InjectTempChangeWithDurationRevertsTargetTempC(t *testing.T) {
	ft := NewFaultTracker(nil)
	state := SimulationState{AerationActive: true, BiofilterEfficiency: 1.0, TempC: 28.0, TargetTempC: 28.0}

	state, ev := ft.ApplyIntervention(5, state, RunCommand{
		Kind:      "INTERVENE",
		Action:    "INJECT",
		EventType: "TEMP_CHANGE",
		Params:    map[string]any{"targetTempCelsius": 20.0, "durationMinutes": float64(5)},
	})
	if ev.Status != "APPLIED" || state.TargetTempC != 20.0 || state.TempC != 28.0 {
		t.Fatalf("unexpected state/event after INJECT TEMP_CHANGE: state=%+v ev=%+v", state, ev)
	}

	state, _, events := ft.AdvanceMinute(10, state)
	if len(events) != 1 || events[0].Kind != "FAULT_ENDED" {
		t.Fatalf("expected FAULT_ENDED at minute 10, got %+v", events)
	}
	if state.TargetTempC != 28.0 {
		t.Fatalf("expected TargetTempC restored to 28.0, got %v", state.TargetTempC)
	}
}
