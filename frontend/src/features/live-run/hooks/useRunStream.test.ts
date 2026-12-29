import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunSnapshotResponse, TelemetryPoint } from '../../../shared/api/types';
import { useRunStream } from './useRunStream';

type EventListenerFn = (event: MessageEvent) => void;

class MockEventSource {
  static instances: MockEventSource[] = [];
  readonly url: string;
  readonly listeners = new Map<string, EventListenerFn[]>();
  onerror: ((ev: Event) => void) | null = null;
  onopen: ((ev: Event) => void) | null = null;
  close = vi.fn();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: EventListenerFn) {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  removeEventListener(type: string, listener: EventListenerFn) {
    const existing = this.listeners.get(type) ?? [];
    this.listeners.set(
      type,
      existing.filter((item) => item !== listener)
    );
  }

  emit(type: string, data: unknown) {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    const event = new MessageEvent(type, { data: payload });
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function makePoint(simulatedMinute: number, odMgL = 6.2): TelemetryPoint {
  return {
    runId: 'run-123',
    simulatedMinute,
    odMgL,
    odSatPct: 82,
    tempC: 28,
    ph: 7.1,
    tanMgL: 0.4,
    nh3MgL: 0.01,
    no2MgL: 0.05,
    co2MgL: 8,
    alkalinityMgLCaCO3: 80,
    livingFishCount: 1000,
    avgWeightGrams: 120,
    biomassKg: 120,
    survivalPct: 100,
    fcr: 1.2,
    cumulativeFeedKg: 1.5,
  };
}

function makeSnapshot(points: TelemetryPoint[]): RunSnapshotResponse {
  return {
    run: {
      id: 'run-123',
      presetId: null,
      tankId: 'tank-1',
      status: 'RUNNING',
      speedMultiplier: 2,
      totalSimulatedMinutes: null,
      summaryMetrics: null,
      failureReason: null,
      createdAt: '2026-12-28T10:00:00Z',
      startedAt: '2026-12-28T10:00:01Z',
      finishedAt: null,
    },
    tank: {
      id: 'tank-1',
      name: 'Tanque 01',
      volumeM3: 20,
      totalSystemVolumeM3: 25,
      maxDensityKgM3: 35,
      aerationCapacity: 100,
      recirculationFlowM3h: 30,
      freshWaterFlowM3h: 2,
    },
    config: {
      batch: {
        fishCount: 1000,
        initialAvgWeightGrams: 120,
        waterTempCelsius: 28,
        ph: 7.1,
        alkalinityMgLCaCO3: 80,
        dailyFeedRatePercent: 3,
        feedMealsPerDay: 3,
        proteinPercent: 32,
      },
      durationSimulatedMinutes: 120,
      initialSpeedMultiplier: 2,
      scheduledFaults: [],
    },
    telemetryPoints: points,
    events: [],
    alerts: [],
    summaryMetrics: null,
  };
}

describe('useRunStream', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hidrata via GET /api/runs/{runId}, abre EventSource com afterMinute e escuta eventos nomeados sem duplicar pontos', async () => {
    const initialPoints = [makePoint(0, 6.5), makePoint(1, 6.4)];
    const getSnapshotSpy = vi
      .spyOn(runsApi, 'getSnapshot')
      .mockResolvedValueOnce(makeSnapshot(initialPoints));

    const { result } = renderHook(() => useRunStream('run-123'));

    await waitFor(() => {
      expect(result.current.snapshot).not.toBeNull();
    });

    expect(getSnapshotSpy).toHaveBeenCalledWith('run-123');
    expect(MockEventSource.instances).toHaveLength(1);

    const es = MockEventSource.instances[0];
    expect(es.url).toBe('/api/runs/run-123/stream?afterMinute=1');

    // Confirma registro de listeners nomeados
    expect(es.listeners.has('telemetry')).toBe(true);
    expect(es.listeners.has('alert')).toBe(true);
    expect(es.listeners.has('event_applied')).toBe(true);
    expect(es.listeners.has('run_completed')).toBe(true);
    expect(es.listeners.has('heartbeat')).toBe(true);

    // Emite telemetry com ponto duplicado (minuto 1) e ponto novo (minuto 2)
    act(() => {
      es.emit('telemetry', {
        runId: 'run-123',
        speedMultiplier: 5,
        points: [makePoint(1, 6.3), makePoint(2, 5.8)],
      });
    });

    expect(result.current.points.map((p) => p.simulatedMinute)).toEqual([0, 1, 2]);
    expect(result.current.speedMultiplier).toBe(5);

    // Emite alert e event_applied
    act(() => {
      es.emit('alert', {
        id: 'alert-1',
        eventId: 'ev-alert-1',
        runId: 'run-123',
        simulatedMinute: 2,
        severity: 'WARNING',
        alertType: 'LOW_OD',
        metric: 'odMgL',
        value: 4.5,
        threshold: 5.0,
        message: 'OD abaixo de 5.0 mg/L',
        occurredAt: '2026-12-28T10:02:00Z',
      });
      es.emit('event_applied', {
        id: 'ev-1',
        eventId: 'ev-1',
        runId: 'run-123',
        simulatedMinute: 2,
        kind: 'AERATION_OFF',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { durationMinutes: 30 },
        occurredAt: '2026-12-28T10:02:00Z',
      });
      es.emit('heartbeat', 'ping');
    });

    expect(result.current.alerts).toHaveLength(1);
    expect(result.current.events).toHaveLength(1);

    // Emite run_completed e confirma fechamento do EventSource
    act(() => {
      es.emit('run_completed', {
        finalStatus: 'COMPLETED',
        totalSimulatedMinutes: 120,
        summaryMetrics: {
          minOdMgL: 4.5,
          maxNh3MgL: 0.02,
          maxCo2MgL: 12,
          maxNo2MgL: 0.1,
          finalBiomassKg: 125,
          finalSurvivalPct: 99,
          finalFcr: 1.25,
          totalAlertsCount: 1,
          criticalAlertsCount: 0,
        },
        failureReason: null,
      });
    });

    expect(result.current.status).toBe('COMPLETED');
    expect(es.close).toHaveBeenCalledTimes(1);
  });
});
