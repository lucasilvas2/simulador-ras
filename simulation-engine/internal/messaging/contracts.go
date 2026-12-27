package messaging

// StartCommand representa o payload do evento simulation.command.start.
type StartCommand struct {
	EventID        string           `json:"eventId"`
	RunID          string           `json:"runId"`
	OccurredAt     string           `json:"occurredAt"`
	SchemaVersion  string           `json:"schemaVersion"`
	Tank           TankConfig       `json:"tank"`
	Batch          BatchConfig      `json:"batch"`
	Simulation     SimulationConfig `json:"simulation"`
	ScheduledFaults []ScheduledFault `json:"scheduledFaults"`
}

type TankConfig struct {
	VolumeM3             float64 `json:"volumeM3"`
	TotalSystemVolumeM3  float64 `json:"totalSystemVolumeM3"`
	MaxDensityKgM3       float64 `json:"maxDensityKgM3"`
	AerationCapacity     float64 `json:"aerationCapacity"`
	RecirculationFlowM3h float64 `json:"recirculationFlowM3h"`
	FreshWaterFlowM3h    float64 `json:"freshWaterFlowM3h"`
}

type BatchConfig struct {
	FishCount             int     `json:"fishCount"`
	InitialAvgWeightGrams float64 `json:"initialAvgWeightGrams"`
	WaterTempCelsius      float64 `json:"waterTempCelsius"`
	PH                    float64 `json:"ph"`
	AlkalinityMgLCaCO3    float64 `json:"alkalinityMgLCaCO3"`
	DailyFeedRatePercent  float64 `json:"dailyFeedRatePercent"`
	FeedMealsPerDay       int     `json:"feedMealsPerDay"`
	ProteinPercent        float64 `json:"proteinPercent"`
}

type SimulationConfig struct {
	DurationSimulatedMinutes int `json:"durationSimulatedMinutes"`
	InitialSpeedMultiplier   int `json:"initialSpeedMultiplier"`
}

type ScheduledFault struct {
	FaultEventID    string         `json:"faultEventId"`
	Type            string         `json:"type"`
	StartMinute     int            `json:"startMinute"`
	DurationMinutes int            `json:"durationMinutes"`
	Params          map[string]any `json:"params"`
}

// EventApplied representa o payload do evento simulation.event.applied.
type EventApplied struct {
	EventID         string         `json:"eventId"`
	RunID           string         `json:"runId"`
	OccurredAt      string         `json:"occurredAt"`
	SchemaVersion   string         `json:"schemaVersion"`
	SimulatedMinute int            `json:"simulatedMinute"`
	Kind            string         `json:"kind"`
	Action          string         `json:"action,omitempty"`
	TargetEventID   *string        `json:"targetEventId"`
	Status          string         `json:"status"`
	Reason          *string        `json:"reason"`
	Details         map[string]any `json:"details,omitempty"`
}

// RunCompleted representa o payload do evento simulation.run.completed.
type RunCompleted struct {
	EventID               string         `json:"eventId"`
	RunID                 string         `json:"runId"`
	OccurredAt            string         `json:"occurredAt"`
	SchemaVersion         string         `json:"schemaVersion"`
	FinalStatus           string         `json:"finalStatus"`
	TotalSimulatedMinutes int            `json:"totalSimulatedMinutes"`
	SummaryMetrics        SummaryMetrics `json:"summaryMetrics"`
	FailureReason         *string        `json:"failureReason"`
}

type SummaryMetrics struct {
	MinOdMgL            float64 `json:"minOdMgL"`
	MaxNh3MgL           float64 `json:"maxNh3MgL"`
	MaxCo2MgL           float64 `json:"maxCo2MgL"`
	MaxNo2MgL           float64 `json:"maxNo2MgL"`
	FinalBiomassKg      float64 `json:"finalBiomassKg"`
	FinalSurvivalPct    float64 `json:"finalSurvivalPct"`
	FinalFcr            float64 `json:"finalFcr"`
	TotalAlertsCount    int     `json:"totalAlertsCount"`
	CriticalAlertsCount int     `json:"criticalAlertsCount"`
}
