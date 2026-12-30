export type RunStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'STOPPED'
  | 'FAILED';

export interface BatchConfig {
  fishCount: number;
  initialAvgWeightGrams: number;
  waterTempCelsius: number;
  ph: number;
  alkalinityMgLCaCO3: number;
  dailyFeedRatePercent: number;
  feedMealsPerDay: number;
  mealMinutesOfDay?: number[] | null;
  proteinPercent: number;
}

export interface ScheduledFault {
  faultEventId?: string | null;
  type: string;
  startMinute: number;
  durationMinutes?: number | null;
  params?: Record<string, unknown>;
}

export interface RunConfig {
  batch: BatchConfig;
  durationSimulatedMinutes: number;
  initialSpeedMultiplier: number;
  scheduledFaults: ScheduledFault[];
}

export interface SummaryMetrics {
  minOdMgL: number;
  maxNh3MgL: number;
  maxCo2MgL: number;
  maxNo2MgL: number;
  finalBiomassKg: number;
  finalSurvivalPct: number;
  finalFcr: number;
  totalAlertsCount: number;
  criticalAlertsCount: number;
}

export interface TelemetryPoint {
  runId: string;
  simulatedMinute: number;
  odMgL: number;
  odSatPct: number;
  tempC: number;
  ph: number;
  tanMgL: number;
  nh3MgL: number;
  no2MgL: number;
  co2MgL: number;
  alkalinityMgLCaCO3: number;
  livingFishCount: number;
  avgWeightGrams: number;
  biomassKg: number;
  survivalPct: number;
  fcr: number;
  cumulativeFeedKg: number;
}

export interface RunEvent {
  id: string;
  eventId: string;
  runId: string;
  simulatedMinute: number;
  kind: string;
  action: string;
  targetEventId: string | null;
  status: string;
  reason: string | null;
  details: Record<string, unknown>;
  occurredAt: string;
}

export interface RunAlert {
  id: string;
  eventId: string;
  runId: string;
  simulatedMinute: number;
  severity: string;
  alertType: string;
  metric: string;
  value: number;
  threshold: number;
  message: string;
  occurredAt: string;
}

export interface TankResponse {
  id: string;
  name: string;
  volumeM3: number;
  totalSystemVolumeM3: number;
  maxDensityKgM3: number;
  aerationCapacity: number;
  recirculationFlowM3h: number;
  freshWaterFlowM3h: number;
}

export interface PresetResponse {
  id: string;
  name: string;
  description: string;
  defaultTankId: string;
  batchConfig: BatchConfig;
  durationSimulatedMinutes: number;
  scheduledFaults: ScheduledFault[];
}

export interface CreateRunRequest {
  name?: string | null;
  presetId?: string | null;
  tankId?: string | null;
  batch?: BatchConfig | null;
  durationSimulatedMinutes?: number | null;
  initialSpeedMultiplier?: number | null;
  scheduledFaults?: ScheduledFault[] | null;
}

export interface CreateRunResponse {
  runId: string;
  status: RunStatus;
}

export interface RunSummaryResponse {
  id: string;
  name?: string | null;
  presetId: string | null;
  tankId: string;
  status: RunStatus;
  speedMultiplier: number;
  totalSimulatedMinutes: number | null;
  summaryMetrics: SummaryMetrics | null;
  failureReason: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface RunSnapshotResponse {
  run: RunSummaryResponse;
  tank: TankResponse;
  config: RunConfig;
  telemetryPoints: TelemetryPoint[];
  events: RunEvent[];
  alerts: RunAlert[];
  summaryMetrics: SummaryMetrics | null;
}

export interface ComparisonDeltas {
  minOdMgL: number;
  finalSurvivalPct: number;
  finalFcr: number;
  maxCo2MgL: number;
  maxNh3MgL: number;
}

export interface RunCompareResponse {
  runA: RunSummaryResponse;
  runB: RunSummaryResponse;
  deltas: ComparisonDeltas;
}

export type ControlAction =
  | 'PAUSE'
  | 'RESUME'
  | 'SET_SPEED'
  | 'FAST_FORWARD'
  | 'STOP';

export interface ControlRunRequest {
  action: ControlAction | string;
  speedMultiplier?: number | null;
}

export type InterveneAction =
  | 'INJECT'
  | 'RESTORE_AERATION'
  | 'CANCEL_SCHEDULED'
  | 'CANCEL_NEXT_MEAL';

export interface InterveneRunRequest {
  action: InterveneAction | string;
  eventType?: string | null;
  targetEventId?: string | null;
  params?: Record<string, unknown> | null;
}
