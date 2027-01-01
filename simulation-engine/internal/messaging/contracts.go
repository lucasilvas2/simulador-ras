package messaging

// StartCommand representa o payload do evento simulation.command.start.
type StartCommand struct {
	EventID         string           `json:"eventId"`
	RunID           string           `json:"runId"`
	OccurredAt      string           `json:"occurredAt"`
	SchemaVersion   string           `json:"schemaVersion"`
	Tank            TankConfig       `json:"tank"`
	Batch           BatchConfig      `json:"batch"`
	Simulation      SimulationConfig `json:"simulation"`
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
	MealMinutesOfDay      []int   `json:"mealMinutesOfDay,omitempty"`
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

// ControlCommand representa o payload do evento simulation.command.control.
type ControlCommand struct {
	EventID         string `json:"eventId"`
	RunID           string `json:"runId"`
	OccurredAt      string `json:"occurredAt"`
	SchemaVersion   string `json:"schemaVersion"`
	Action          string `json:"action"`
	SpeedMultiplier int    `json:"speedMultiplier,omitempty"`
}

// InterveneCommand representa o payload do evento simulation.command.intervene.
type InterveneCommand struct {
	EventID       string         `json:"eventId"`
	RunID         string         `json:"runId"`
	OccurredAt    string         `json:"occurredAt"`
	SchemaVersion string         `json:"schemaVersion"`
	Action        string         `json:"action"`
	EventType     string         `json:"eventType"`
	TargetEventID *string        `json:"targetEventId"`
	Params        map[string]any `json:"params"`
}

// TelemetryTickBatch representa o payload do evento simulation.telemetry.tick.
type TelemetryTickBatch struct {
	EventID         string           `json:"eventId"`
	RunID           string           `json:"runId"`
	OccurredAt      string           `json:"occurredAt"`
	SchemaVersion   string           `json:"schemaVersion"`
	SpeedMultiplier float64          `json:"speedMultiplier"`
	Points          []TelemetryPoint `json:"points"`
}

// TelemetryPoint representa um ponto de telemetria por minuto simulado.
type TelemetryPoint struct {
	SimulatedMinute    int     `json:"simulatedMinute"`
	OdMgL              float64 `json:"odMgL"`
	OdSatPct           float64 `json:"odSatPct"`
	TempC              float64 `json:"tempC"`
	Ph                 float64 `json:"ph"`
	TanMgL             float64 `json:"tanMgL"`
	Nh3MgL             float64 `json:"nh3MgL"`
	No2MgL             float64 `json:"no2MgL"`
	Co2MgL             float64 `json:"co2MgL"`
	AlkalinityMgLCaCO3 float64 `json:"alkalinityMgLCaCO3"`
	LivingFishCount    int     `json:"livingFishCount"`
	AvgWeightGrams     float64 `json:"avgWeightGrams"`
	BiomassKg          float64 `json:"biomassKg"`
	SurvivalPct        float64 `json:"survivalPct"`
	Fcr                float64 `json:"fcr"`
	CumulativeFeedKg   float64 `json:"cumulativeFeedKg"`
}

// AlertTriggered representa o payload do evento simulation.alert.triggered.
type AlertTriggered struct {
	EventID         string  `json:"eventId"`
	RunID           string  `json:"runId"`
	OccurredAt      string  `json:"occurredAt"`
	SchemaVersion   string  `json:"schemaVersion"`
	SimulatedMinute int     `json:"simulatedMinute"`
	Severity        string  `json:"severity"`
	AlertType       string  `json:"alertType"`
	Metric          string  `json:"metric"`
	Value           float64 `json:"value"`
	Threshold       float64 `json:"threshold"`
	Message         string  `json:"message"`
}
