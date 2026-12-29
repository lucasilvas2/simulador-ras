package simulation

import (
	"math"
)

type ScheduledFaultInput struct {
	FaultEventID    string
	Type            string // AERATION_OFF, TEMP_CHANGE, OVERFEEDING, FILTER_DEGRADATION
	StartMinute     int
	DurationMinutes int
	Params          map[string]any
}

const (
	faultStatusPending   = "PENDING"
	faultStatusActive    = "ACTIVE"
	faultStatusEnded     = "ENDED"
	faultStatusCancelled = "CANCELLED"
)

type trackedFault struct {
	input     ScheduledFaultInput
	status    string
	prevTempC float64
}

type FaultTracker struct {
	faults []*trackedFault
	byID   map[string]*trackedFault
}

func NewFaultTracker(scheduled []ScheduledFaultInput) *FaultTracker {
	ft := &FaultTracker{
		faults: make([]*trackedFault, 0, len(scheduled)),
		byID:   make(map[string]*trackedFault, len(scheduled)),
	}
	for _, s := range scheduled {
		tf := &trackedFault{
			input:  s,
			status: faultStatusPending,
		}
		ft.faults = append(ft.faults, tf)
		if s.FaultEventID != "" {
			ft.byID[s.FaultEventID] = tf
		}
	}
	return ft
}

func (ft *FaultTracker) AdvanceMinute(minute int, state SimulationState) (SimulationState, float64, []EventAppliedData) {
	var events []EventAppliedData

	state, endedEvents := ft.endExpiredFaults(minute, state)
	events = append(events, endedEvents...)

	state, extraFeedKg, startedEvents := ft.startPendingFaults(minute, state)
	events = append(events, startedEvents...)

	return state, extraFeedKg, events
}

func (ft *FaultTracker) endExpiredFaults(minute int, state SimulationState) (SimulationState, []EventAppliedData) {
	var events []EventAppliedData
	for _, tf := range ft.faults {
		if tf.status != faultStatusActive || tf.input.DurationMinutes <= 0 {
			continue
		}
		if minute < tf.input.StartMinute+tf.input.DurationMinutes {
			continue
		}

		tf.status = faultStatusEnded
		state = revertFaultEffect(tf, state)

		var targetID *string
		if tf.input.FaultEventID != "" {
			id := tf.input.FaultEventID
			targetID = &id
		}
		events = append(events, EventAppliedData{
			SimulateMinutes: minute,
			Kind:            "FAULT_ENDED",
			Action:          tf.input.Type,
			TargetEventID:   targetID,
			Status:          "APPLIED",
		})
	}
	return state, events
}

func (ft *FaultTracker) startPendingFaults(minute int, state SimulationState) (SimulationState, float64, []EventAppliedData) {
	extraFeedKg := 0.0
	var events []EventAppliedData

	for _, tf := range ft.faults {
		if tf.status != faultStatusPending || minute < tf.input.StartMinute {
			continue
		}

		tf.status = faultStatusActive
		var feed float64
		state, feed = applyFaultStart(tf, state)
		extraFeedKg += feed

		id := tf.input.FaultEventID
		events = append(events, EventAppliedData{
			SimulateMinutes: minute,
			Kind:            "FAULT_STARTED",
			Action:          tf.input.Type,
			TargetEventID:   &id,
			Status:          "APPLIED",
		})
	}
	return state, extraFeedKg, events
}

func revertFaultEffect(tf *trackedFault, state SimulationState) SimulationState {
	switch tf.input.Type {
	case "AERATION_OFF":
		state.AerationActive = true
	case "FILTER_DEGRADATION":
		state.BiofilterEfficiency = 1.0
	case "TEMP_CHANGE":
		if tf.prevTempC > 0 {
			state.TargetTempC = tf.prevTempC
		}
	}
	return state
}

func applyFaultStart(tf *trackedFault, state SimulationState) (SimulationState, float64) {
	extraFeedKg := 0.0
	switch tf.input.Type {
	case "AERATION_OFF":
		state.AerationActive = false
	case "TEMP_CHANGE":
		tf.prevTempC = effectiveTargetTempC(state)
		if target, ok := floatParam(tf.input.Params, "targetTempCelsius"); ok {
			state.TargetTempC = target
		}
	case "OVERFEEDING":
		if feed, ok := floatParam(tf.input.Params, "extraFeedKg"); ok && feed > 0 {
			extraFeedKg = feed
		}
	case "FILTER_DEGRADATION":
		if eff, ok := floatParam(tf.input.Params, "efficiencyFactor"); ok {
			state.BiofilterEfficiency = math.Max(0, math.Min(1.0, eff))
		}
	}
	return state, extraFeedKg
}

func (ft *FaultTracker) ApplyIntervention(minute int, state SimulationState, cmd RunCommand) (SimulationState, EventAppliedData) {
	ev := EventAppliedData{
		SimulateMinutes: minute,
		Kind:            cmd.Kind,
		Action:          cmd.Action,
		TargetEventID:   cmd.TargetEventID,
		Status:          "APPLIED",
	}

	switch cmd.Action {
	case "RESTORE_AERATION":
		state.AerationActive = true
		ft.endActiveFaultsByType("AERATION_OFF")
		return state, ev

	case "ADJUST_TEMP":
		target, ok := floatParam(cmd.Params, "targetTempCelsius")
		if !ok {
			return state, rejectEvent(ev, "missing or invalid targetTempCelsius")
		}
		state.TargetTempC = target
		ft.endActiveFaultsByType("TEMP_CHANGE")
		return state, ev

	case "CANCEL_SCHEDULED":
		if errMsg := ft.cancelScheduledFault(cmd.TargetEventID); errMsg != "" {
			return state, rejectEvent(ev, errMsg)
		}
		return state, ev

	case "INJECT":
		prevTarget := effectiveTargetTempC(state)
		newState, errMsg := applyInjectIntervention(state, cmd)
		if errMsg != "" {
			return state, rejectEvent(ev, errMsg)
		}
		ev.Kind = "FAULT_STARTED"
		ev.Action = cmd.EventType
		ev.Details = cmd.Params

		if dur, ok := floatParam(cmd.Params, "durationMinutes"); ok && dur > 0 {
			ft.faults = append(ft.faults, &trackedFault{
				input: ScheduledFaultInput{
					Type:            cmd.EventType,
					StartMinute:     minute,
					DurationMinutes: int(math.Round(dur)),
					Params:          cmd.Params,
				},
				status:    faultStatusActive,
				prevTempC: prevTarget,
			})
		}
		return newState, ev

	default:
		return state, rejectEvent(ev, "unsupported intervention action")
	}
}

func (ft *FaultTracker) endActiveFaultsByType(faultType string) {
	for _, tf := range ft.faults {
		if tf.status == faultStatusActive && tf.input.Type == faultType {
			tf.status = faultStatusEnded
		}
	}
}

func (ft *FaultTracker) cancelScheduledFault(targetID *string) string {
	if targetID == nil || *targetID == "" {
		return "missing TargetEventID"
	}
	tf, exists := ft.byID[*targetID]
	if !exists || tf.status != faultStatusPending {
		return "scheduled fault not found or already started"
	}
	tf.status = faultStatusCancelled
	return ""
}

func applyInjectIntervention(state SimulationState, cmd RunCommand) (SimulationState, string) {
	switch cmd.EventType {
	case "AERATION_OFF":
		state.AerationActive = false
		return state, ""
	case "TEMP_CHANGE":
		target, ok := floatParam(cmd.Params, "targetTempCelsius")
		if !ok {
			return state, "missing or invalid targetTempCelsius"
		}
		state.TargetTempC = target
		return state, ""
	case "OVERFEEDING":
		feed, ok := floatParam(cmd.Params, "extraFeedKg")
		if !ok || feed <= 0 {
			return state, "missing or invalid extraFeedKg"
		}
		state.UneatenFeedKg += feed
		state.CumulativeFeedKg += feed
		return state, ""
	case "FILTER_DEGRADATION":
		eff, ok := floatParam(cmd.Params, "efficiencyFactor")
		if !ok {
			return state, "missing or invalid efficiencyFactor"
		}
		state.BiofilterEfficiency = math.Max(0, math.Min(1.0, eff))
		return state, ""
	default:
		return state, "unsupported fault event type"
	}
}

func rejectEvent(ev EventAppliedData, reason string) EventAppliedData {
	ev.Status = "REJECTED"
	ev.Reason = &reason
	return ev
}

func floatParam(params map[string]any, key string) (float64, bool) {
	if params == nil {
		return 0, false
	}
	raw, ok := params[key]
	if !ok {
		return 0, false
	}
	switch v := raw.(type) {
	case float64:
		return v, true
	case float32:
		return float64(v), true
	case int:
		return float64(v), true
	case int64:
		return float64(v), true
	default:
		return 0, false
	}
}
