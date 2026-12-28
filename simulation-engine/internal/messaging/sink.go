package messaging

import (
	"context"
	"crypto/rand"
	"fmt"
	"simulador-ras/simulation-engine/internal/simulation"
	"time"
)

// EventSinkAdapter implementa simulation.EventSink publicando eventos no RabbitMQ.
type EventSinkAdapter struct {
	mq *RabbitMQ
}

// NewEventSink cria um adapter de EventSink conectado ao RabbitMQ.
func NewEventSink(mq *RabbitMQ) *EventSinkAdapter {
	return &EventSinkAdapter{mq: mq}
}

func (s *EventSinkAdapter) PublishEventApplied(ctx context.Context, data simulation.EventAppliedData) error {
	payload := EventApplied{
		EventID:         newEventID(),
		RunID:           data.RunId,
		OccurredAt:      nowRFC3339(),
		SchemaVersion:   "1.0",
		SimulatedMinute: data.SimulateMinutes,
		Kind:            data.Kind,
		Action:          data.Action,
		TargetEventID:   data.TargetEventID,
		Status:          data.Status,
		Reason:          data.Reason,
		Details:         data.Details,
	}
	return s.mq.PublishJSON(ctx, RoutingKeyEventApplied, payload)
}

func (s *EventSinkAdapter) PublishTelemetryBatch(ctx context.Context, batch simulation.TelemetryBatchData) error {
	points := make([]TelemetryPoint, 0, len(batch.Points))
	for _, p := range batch.Points {
		points = append(points, TelemetryPoint{
			SimulatedMinute:    p.SimulatedMinute,
			OdMgL:              p.OdMgL,
			OdSatPct:           p.OdSatPct,
			TempC:              p.TempC,
			Ph:                 p.Ph,
			TanMgL:             p.TanMgL,
			Nh3MgL:             p.Nh3MgL,
			No2MgL:             p.No2MgL,
			Co2MgL:             p.Co2MgL,
			AlkalinityMgLCaCO3: p.AlkalinityMgLCaCO3,
			LivingFishCount:    p.LivingFishCount,
			AvgWeightGrams:     p.AvgWeightGrams,
			BiomassKg:          p.BiomassKg,
			SurvivalPct:        p.SurvivalPct,
			Fcr:                p.Fcr,
			CumulativeFeedKg:   p.CumulativeFeedKg,
		})
	}

	payload := TelemetryTickBatch{
		EventID:         newEventID(),
		RunID:           batch.RunID,
		OccurredAt:      nowRFC3339(),
		SchemaVersion:   "1.0",
		SpeedMultiplier: batch.SpeedMultiplier,
		Points:          points,
	}
	return s.mq.PublishJSON(ctx, RoutingKeyTelemetryTick, payload)
}

func (s *EventSinkAdapter) PublishAlert(ctx context.Context, alert simulation.AlertData) error {
	payload := AlertTriggered{
		EventID:         newEventID(),
		RunID:           alert.RunID,
		OccurredAt:      nowRFC3339(),
		SchemaVersion:   "1.0",
		SimulatedMinute: alert.SimulatedMinute,
		Severity:        alert.Severity,
		AlertType:       alert.AlertType,
		Metric:          alert.Metric,
		Value:           alert.Value,
		Threshold:       alert.Threshold,
		Message:         alert.Message,
	}
	return s.mq.PublishJSON(ctx, RoutingKeyAlertTriggered, payload)
}

func (s *EventSinkAdapter) PublishRunCompleted(ctx context.Context, result simulation.RunResult) error {
	var failureReason *string
	if result.FailureReason != "" {
		reason := result.FailureReason
		failureReason = &reason
	}

	payload := RunCompleted{
		EventID:               newEventID(),
		RunID:                 result.RunID,
		OccurredAt:            nowRFC3339(),
		SchemaVersion:         "1.0",
		FinalStatus:           result.FinalStatus,
		TotalSimulatedMinutes: result.TotalSimulatedMinutes,
		SummaryMetrics: SummaryMetrics{
			MinOdMgL:            result.MinOdMgL,
			MaxNh3MgL:           result.MaxNh3MgL,
			MaxCo2MgL:           result.MaxCo2MgL,
			MaxNo2MgL:           result.MaxNo2MgL,
			FinalBiomassKg:      result.FinalBiomassKg,
			FinalSurvivalPct:    result.FinalSurvivalPct,
			FinalFcr:            result.FinalFcr,
			TotalAlertsCount:    result.TotalAlertsCount,
			CriticalAlertsCount: result.CriticalAlertsCount,
		},
		FailureReason: failureReason,
	}
	return s.mq.PublishJSON(ctx, RoutingKeyRunCompleted, payload)
}

func nowRFC3339() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func newEventID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}
