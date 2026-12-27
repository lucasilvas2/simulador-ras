package simulation

import "context"

type EventAppliedData struct {
	RunId           string
	SimulateMinutes int
	Kind            string
	Status          string
	Action          string
	TargetEventId   *string
	Reason          *string
	Details         map[string]interface{}
}

type TelemetryPointData struct {
	SimulatedMinute    int
	OdMgL              float64
	OdSatPct           float64
	TempC              float64
	Ph                 float64
	TanMgL             float64
	Nh3MgL             float64
	No2MgL             float64
	Co2MgL             float64
	AlkalinityMgLCaCO3 float64
	LivingFishCount    int
	AvgWeightGrams     float64
	BiomassKg          float64
	SurvivalPct        float64
	Fcr                float64
	CumulativeFeedKg   float64
}
type TelemetryBatchData struct {
	RunID           string
	SpeedMultiplier float64
	Points          []TelemetryPointData
}

type AlertData struct {
	RunID           string
	SimulatedMinute int
	Severity        string
	AlertType       string
	Metric          string
	Value           float64
	Threshold       float64
	Message         string
}

type EventSink interface {
	PublishEventApplied(ctx context.Context, data EventAppliedData) error
	PublishTelemetryBatch(ctx context.Context, batch TelemetryBatchData) error
	PublishAlert(ctx context.Context, alert AlertData) error
	PublishRunCompleted(ctx context.Context, result RunResult) error
}

type AlertDeduplicator interface {
	ShouldEmit(ctx context.Context, runID string, alertType string, severity string) (bool, error)
}

type RunCommandSender struct {
	Kind            string // "CONTROL" OU "INTERVENE"
	Action          string // "START", "STOP", "PAUSE", "RESUME", "INTERVENE"
	SpeedMultiplier int
	EventType       string
	TargetEventId   *string
	Params          map[string]interface{}
	ReplyCh         chan error
}
