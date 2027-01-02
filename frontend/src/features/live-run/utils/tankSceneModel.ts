import type { RunEvent, TankResponse, TelemetryPoint } from '../../../shared/api/types';

export type TankOdBand = 'ideal' | 'warning' | 'critical' | 'unknown';
export type TankThermalBand = 'cold' | 'normal' | 'warm';

export interface TankVisualState {
  hasTelemetry: boolean;
  aerationOn: boolean;
  odBand: TankOdBand;
  thermalBand: TankThermalBand;
  fishVisualCount: number;
  surfaceBias: number;
  swimSpeed: number;
  flowIntensity: number;
  normalFeedActive: boolean;
  overfeedActive: boolean;
}

export interface DeriveTankVisualStateInput {
  latestPoint: TelemetryPoint | null;
  tank: TankResponse | null;
  events: RunEvent[];
  currentMinute: number;
}

const FEED_ACTIVE_WINDOW_MIN = 5;

function classifyOdBand(odMgL: number): Exclude<TankOdBand, 'unknown'> {
  if (odMgL >= 5.0) return 'ideal';
  if (odMgL >= 3.0) return 'warning';
  return 'critical';
}

function classifyThermalBand(tempC: number): TankThermalBand {
  if (tempC < 24.0) return 'cold';
  if (tempC > 30.0) return 'warm';
  return 'normal';
}

function computeFishVisualCount(
  point: TelemetryPoint | null,
  tank: TankResponse | null
): number {
  if (!point || point.livingFishCount <= 0) return 0;
  if (!tank || tank.volumeM3 <= 0 || tank.maxDensityKgM3 <= 0) {
    return Math.min(24, Math.max(6, Math.round(point.livingFishCount / 80)));
  }
  const densityRatio = point.biomassKg / tank.volumeM3 / tank.maxDensityKgM3;
  const scaled = Math.round(8 + Math.min(1.4, Math.max(0, densityRatio)) * 12);
  return Math.min(24, Math.max(6, scaled));
}

export function deriveTankVisualState({
  latestPoint,
  tank,
  events,
  currentMinute,
}: DeriveTankVisualStateInput): TankVisualState {
  let aerationOn = true;
  let latestMealFeedMinute: number | null = null;
  let latestOverfeedMinute: number | null = null;

  for (const ev of events) {
    if (ev.status !== 'APPLIED') continue;
    const isFaultStart = ev.kind === 'FAULT_STARTED';
    const isFaultEnd = ev.kind === 'FAULT_ENDED';

    if (
      ev.kind === 'AERATION_OFF' ||
      (isFaultStart && ev.action === 'AERATION_OFF')
    ) {
      aerationOn = false;
    } else if (
      ev.action === 'RESTORE_AERATION' ||
      ev.kind === 'RESTORE_AERATION' ||
      (isFaultEnd && ev.action === 'AERATION_OFF')
    ) {
      aerationOn = true;
    } else if (ev.kind === 'MEAL_FEED') {
      latestMealFeedMinute = ev.simulatedMinute;
    } else if (
      ev.kind === 'OVERFEEDING' ||
      (isFaultStart && ev.action === 'OVERFEEDING')
    ) {
      latestOverfeedMinute = ev.simulatedMinute;
    }
  }

  const normalFeedActive =
    latestMealFeedMinute !== null &&
    currentMinute - latestMealFeedMinute <= FEED_ACTIVE_WINDOW_MIN;
  const overfeedActive =
    latestOverfeedMinute !== null &&
    currentMinute - latestOverfeedMinute <= FEED_ACTIVE_WINDOW_MIN;

  const flowIntensity =
    tank && tank.volumeM3 > 0
      ? Math.min(1, Math.max(0.15, tank.recirculationFlowM3h / tank.volumeM3))
      : 0.4;

  if (!latestPoint) {
    return {
      hasTelemetry: false,
      aerationOn,
      odBand: 'unknown',
      thermalBand: 'normal',
      fishVisualCount: 0,
      surfaceBias: 0.2,
      swimSpeed: 0.5,
      flowIntensity,
      normalFeedActive,
      overfeedActive,
    };
  }

  const odBand = classifyOdBand(latestPoint.odMgL);
  const surfaceBias =
    odBand === 'ideal' ? 0.15 : odBand === 'warning' ? 0.55 : 0.85;
  const swimSpeed =
    odBand === 'ideal' ? 1.0 : odBand === 'warning' ? 1.35 : 0.45;

  return {
    hasTelemetry: true,
    aerationOn,
    odBand,
    thermalBand: classifyThermalBand(latestPoint.tempC),
    fishVisualCount: computeFishVisualCount(latestPoint, tank),
    surfaceBias,
    swimSpeed,
    flowIntensity,
    normalFeedActive,
    overfeedActive,
  };
}
