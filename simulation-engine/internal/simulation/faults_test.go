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
