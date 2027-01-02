import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RunEvent, TelemetryPoint } from '../../../shared/api/types';
import { createRunStreamStore, useRunStreamSelector } from './runStreamStore';

function makePoint(minute: number, odMgL = 6.2): TelemetryPoint {
  return {
    runId: 'run-1',
    simulatedMinute: minute,
    odMgL,
    odSatPct: 80,
    tempC: 28,
    ph: 7.2,
    tanMgL: 0.4,
    nh3MgL: 0.01,
    no2MgL: 0.05,
    co2MgL: 6,
    alkalinityMgLCaCO3: 80,
    livingFishCount: 1000,
    avgWeightGrams: 500,
    biomassKg: 500,
    survivalPct: 100,
    fcr: 1.2,
    cumulativeFeedKg: 1,
  };
}

function makeEvent(id: string, minute: number): RunEvent {
  return {
    id,
    eventId: id,
    runId: 'run-1',
    simulatedMinute: minute,
    kind: 'AERATION_OFF',
    action: 'INJECT',
    targetEventId: null,
    status: 'APPLIED',
    reason: null,
    details: {},
    occurredAt: '2027-01-01T00:00:00Z',
  };
}

describe('runStreamStore', () => {
  it('preserves events, alerts, and status references when only telemetry points are appended', () => {
    const store = createRunStreamStore('run-1');
    store.setEvents([makeEvent('ev-1', 10)]);
    const initialEventsRef = store.getSnapshot().events;
    const initialAlertsRef = store.getSnapshot().alerts;

    store.appendPoints([makePoint(1), makePoint(2)]);
    const nextState = store.getSnapshot();

    expect(nextState.points).toHaveLength(2);
    expect(nextState.latestPoint?.simulatedMinute).toBe(2);
    expect(nextState.currentMinute).toBe(2);
    expect(nextState.events).toBe(initialEventsRef);
    expect(nextState.alerts).toBe(initialAlertsRef);
  });

  it('notifies subscribers on state changes and stops notifying after unsubscribe', () => {
    const store = createRunStreamStore('run-1');
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.appendPoints([makePoint(5)]);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.appendPoints([makePoint(6)]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('updates status and speedMultiplier via applyControlUpdate', () => {
    const store = createRunStreamStore('run-1');
    store.applyControlUpdate('SET_SPEED', 10);
    expect(store.getSnapshot().speedMultiplier).toBe(10);

    store.applyControlUpdate('PAUSE');
    expect(store.getSnapshot().status).toBe('PAUSED');

    store.applyControlUpdate('RESUME');
    expect(store.getSnapshot().status).toBe('RUNNING');

    store.applyControlUpdate('STOP');
    expect(store.getSnapshot().status).toBe('STOPPED');
  });

  it('keeps referential stability in useRunStreamSelector when slice is equal', () => {
    const store = createRunStreamStore('run-1');
    store.setEvents([makeEvent('ev-1', 10)]);
    store.applyControlUpdate('RESUME');

    const renderCount = vi.fn();
    const { result } = renderHook(() => {
      renderCount();
      return useRunStreamSelector(
        store,
        (s) => ({ events: s.events, status: s.status }),
        (a, b) => a.events === b.events && a.status === b.status
      );
    });

    const firstSlice = result.current;
    expect(renderCount).toHaveBeenCalledTimes(1);

    act(() => {
      store.appendPoints([makePoint(1)]);
    });

    expect(result.current).toBe(firstSlice);
    expect(renderCount).toHaveBeenCalledTimes(1);

    act(() => {
      store.applyControlUpdate('PAUSE');
    });

    expect(result.current.status).toBe('PAUSED');
    expect(renderCount).toHaveBeenCalledTimes(2);
  });
});
