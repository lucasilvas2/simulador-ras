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
