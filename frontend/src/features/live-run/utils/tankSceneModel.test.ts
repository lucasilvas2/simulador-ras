import { describe, expect, it } from 'vitest';
import type { RunEvent, TankResponse, TelemetryPoint } from '../../../shared/api/types';
import { deriveTankVisualState } from './tankSceneModel';

const baseTank: TankResponse = {
  id: 't1',
  name: 'Tanque 01',
  volumeM3: 50,
  totalSystemVolumeM3: 60,
  maxDensityKgM3: 40,
  aerationCapacity: 100,
  recirculationFlowM3h: 12,
  freshWaterFlowM3h: 1,
};

function makePoint(overrides: Partial<TelemetryPoint> = {}): TelemetryPoint {
  return {
    runId: 'r1',
    simulatedMinute: 60,
    odMgL: 6.2,
    odSatPct: 78,
    tempC: 27.0,
    ph: 7.2,
    tanMgL: 0.5,
    nh3MgL: 0.01,
    no2MgL: 0.05,
    co2MgL: 5,
    alkalinityMgLCaCO3: 80,
    livingFishCount: 1000,
    avgWeightGrams: 500,
    biomassKg: 500,
    survivalPct: 100,
    fcr: 1.2,
    cumulativeFeedKg: 20,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<RunEvent>): RunEvent {
  return {
    id: 'e1',
    eventId: 'e1',
    runId: 'r1',
    simulatedMinute: 10,
    kind: 'AERATION_OFF',
    action: 'INJECT',
    targetEventId: null,
    status: 'APPLIED',
    reason: null,
    details: {},
    occurredAt: '2027-01-01T12:00:00Z',
    ...overrides,
  };
}

describe('deriveTankVisualState', () => {
  it('returns unknown state with zero fish when latestPoint is null', () => {
    const state = deriveTankVisualState({
      latestPoint: null,
      tank: baseTank,
      events: [],
      currentMinute: 0,
    });

    expect(state.hasTelemetry).toBe(false);
    expect(state.fishVisualCount).toBe(0);
    expect(state.odBand).toBe('unknown');
    expect(state.aerationOn).toBe(true);
  });

  it('classifies OD bands and increases surfaceBias as OD drops', () => {
    const ideal = deriveTankVisualState({
      latestPoint: makePoint({ odMgL: 5.5 }),
      tank: baseTank,
      events: [],
      currentMinute: 60,
    });
    const warning = deriveTankVisualState({
      latestPoint: makePoint({ odMgL: 4.0 }),
      tank: baseTank,
      events: [],
      currentMinute: 60,
    });
    const critical = deriveTankVisualState({
      latestPoint: makePoint({ odMgL: 2.2 }),
      tank: baseTank,
      events: [],
      currentMinute: 60,
    });

    expect(ideal.odBand).toBe('ideal');
    expect(warning.odBand).toBe('warning');
    expect(critical.odBand).toBe('critical');
    expect(ideal.surfaceBias).toBeLessThan(warning.surfaceBias);
    expect(warning.surfaceBias).toBeLessThan(critical.surfaceBias);
  });

  it('tracks aeration state across AERATION_OFF and RESTORE_AERATION events', () => {
    const offState = deriveTankVisualState({
      latestPoint: makePoint(),
      tank: baseTank,
      events: [makeEvent({ id: 'e1', kind: 'AERATION_OFF', simulatedMinute: 20 })],
      currentMinute: 30,
    });
    expect(offState.aerationOn).toBe(false);

    const restoredState = deriveTankVisualState({
      latestPoint: makePoint(),
      tank: baseTank,
      events: [
        makeEvent({ id: 'e1', kind: 'AERATION_OFF', simulatedMinute: 20 }),
        makeEvent({
          id: 'e2',
          kind: 'RESTORE_AERATION',
          action: 'RESTORE_AERATION',
          simulatedMinute: 25,
        }),
      ],
      currentMinute: 30,
    });
    expect(restoredState.aerationOn).toBe(true);
  });

  it('classifies thermal bands and recent overfeeding window', () => {
    const cold = deriveTankVisualState({
      latestPoint: makePoint({ tempC: 21.0 }),
      tank: baseTank,
      events: [],
      currentMinute: 60,
    });
    const normal = deriveTankVisualState({
      latestPoint: makePoint({ tempC: 27.0 }),
      tank: baseTank,
      events: [],
      currentMinute: 60,
    });
    const warmRecent = deriveTankVisualState({
      latestPoint: makePoint({ tempC: 32.5 }),
      tank: baseTank,
      events: [makeEvent({ id: 'e3', kind: 'OVERFEEDING', simulatedMinute: 58 })],
      currentMinute: 60,
    });
    const staleOverfeed = deriveTankVisualState({
      latestPoint: makePoint(),
      tank: baseTank,
      events: [makeEvent({ id: 'e4', kind: 'OVERFEEDING', simulatedMinute: 40 })],
      currentMinute: 60,
    });

    expect(cold.thermalBand).toBe('cold');
    expect(normal.thermalBand).toBe('normal');
    expect(warmRecent.thermalBand).toBe('warm');
    expect(warmRecent.overfeedActive).toBe(true);
    expect(staleOverfeed.overfeedActive).toBe(false);
  });

  it('tracks recent normal MEAL_FEED events within active window', () => {
    const recentMeal = deriveTankVisualState({
      latestPoint: makePoint(),
      tank: baseTank,
      events: [makeEvent({ id: 'm1', kind: 'MEAL_FEED', simulatedMinute: 57 })],
      currentMinute: 60,
    });
    const staleMeal = deriveTankVisualState({
      latestPoint: makePoint(),
      tank: baseTank,
      events: [makeEvent({ id: 'm2', kind: 'MEAL_FEED', simulatedMinute: 45 })],
      currentMinute: 60,
    });

    expect(recentMeal.normalFeedActive).toBe(true);
    expect(recentMeal.overfeedActive).toBe(false);
    expect(staleMeal.normalFeedActive).toBe(false);
  });
});
