import { describe, expect, it } from 'vitest';
import type { RunEvent, ScheduledFault } from '../../../shared/api/types';
import {
  deriveActionTimeline,
  deriveEventMarkers,
} from './deriveActionTimeline';

const baseFault: ScheduledFault = {
  faultEventId: 'fault-1',
  type: 'AERATION_OFF',
  startMinute: 180,
  durationMinutes: 45,
};

function makeEvent(overrides: Partial<RunEvent>): RunEvent {
  return {
    id: 'ev-1',
    eventId: 'ev-1',
    runId: 'run-1',
    simulatedMinute: 100,
    kind: 'TEMP_CHANGE',
    action: 'INJECT',
    targetEventId: null,
    status: 'APPLIED',
    reason: null,
    details: { targetTempCelsius: 31.5 },
    occurredAt: '2026-12-29T12:00:00Z',
    ...overrides,
  };
}

describe('deriveActionTimeline', () => {
  it('marks future scheduled fault as SCHEDULED and cancellable when faultEventId exists', () => {
    const items = deriveActionTimeline([baseFault], [], 120, false);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      faultEventId: 'fault-1',
      status: 'SCHEDULED',
      minute: 180,
      canCancel: true,
    });
  });

  it('keeps fault visible as FIRING without cancel button when currentMinute >= startMinute and APPLIED event not yet received', () => {
    const items = deriveActionTimeline([baseFault], [], 180, false);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      faultEventId: 'fault-1',
      status: 'FIRING',
      canCancel: false,
    });
  });

  it('transitions scheduled fault to CANCELLED when CANCEL_SCHEDULED is APPLIED', () => {
    const cancelEv = makeEvent({
      id: 'ev-cancel',
      kind: 'CANCEL_SCHEDULED',
      action: 'CANCEL_SCHEDULED',
      targetEventId: 'fault-1',
      simulatedMinute: 150,
    });
    const items = deriveActionTimeline([baseFault], [cancelEv], 150, false);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      faultEventId: 'fault-1',
      status: 'CANCELLED',
      canCancel: false,
    });
  });

  it('ignores REJECTED events in timeline and marks OVERFEEDING as irreversible', () => {
    const appliedOverfeed = makeEvent({
      id: 'ev-over',
      kind: 'OVERFEEDING',
      simulatedMinute: 75,
      details: { extraFeedKg: 2.5 },
    });
    const rejected = makeEvent({
      id: 'ev-rej',
      kind: 'CANCEL_SCHEDULED',
      action: 'CANCEL_SCHEDULED',
      status: 'REJECTED',
    });
    const items = deriveActionTimeline([], [appliedOverfeed, rejected], 100, false);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      status: 'APPLIED',
      reversible: false,
      minute: 75,
    });
  });

  it('derives chart markers only from APPLIED non-cancellation events', () => {
    const markers = deriveEventMarkers([
      makeEvent({ id: '1', kind: 'OVERFEEDING', simulatedMinute: 75 }),
      makeEvent({ id: '2', kind: 'CANCEL_SCHEDULED', action: 'CANCEL_SCHEDULED', simulatedMinute: 90 }),
      makeEvent({ id: '3', kind: 'AERATION_OFF', status: 'REJECTED', simulatedMinute: 95 }),
    ]);
    expect(markers).toEqual([
      { minute: 75, label: '01h15 · Superalimentação', kind: 'OVERFEEDING' },
    ]);
  });

  it('humanizes FILTER_DEGRADATION and ignores internal lifecycle events in timeline and markers', () => {
    const events = [
      makeEvent({ id: 'ev-start', kind: 'RUN_STARTED', simulatedMinute: 0 }),
      makeEvent({ id: 'ev-pause', kind: 'RUN_PAUSED', simulatedMinute: 10 }),
      makeEvent({ id: 'ev-resume', kind: 'RUN_RESUMED', simulatedMinute: 20 }),
      makeEvent({ id: 'ev-complete', kind: 'RUN_COMPLETED', simulatedMinute: 30 }),
      makeEvent({ id: 'ev-stop', kind: 'RUN_STOPPED', simulatedMinute: 40 }),
      makeEvent({ id: 'ev-fail', kind: 'RUN_FAILED', simulatedMinute: 50 }),
      makeEvent({
        id: 'ev-filter',
        kind: 'FILTER_DEGRADATION',
        simulatedMinute: 60,
        details: {},
      }),
    ];

    const items = deriveActionTimeline([], events, 120, false);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'FILTER_DEGRADATION',
      title: 'Degradação do Biofiltro',
      minute: 60,
      status: 'APPLIED',
    });

    const markers = deriveEventMarkers(events);
    expect(markers).toEqual([
      {
        minute: 60,
        label: '01h00 · Degradação do Biofiltro',
        kind: 'FILTER_DEGRADATION',
      },
    ]);
  });

  it('translates FAULT_STARTED / FAULT_ENDED via action and ignores CONTROL events', () => {
    const events: RunEvent[] = [
      makeEvent({
        id: 'ev-ctrl',
        kind: 'CONTROL',
        action: 'SET_SPEED',
        simulatedMinute: 261,
      }),
      makeEvent({
        id: 'ev-fs',
        kind: 'FAULT_STARTED',
        action: 'FILTER_DEGRADATION',
        targetEventId: 'f-1',
        simulatedMinute: 90,
      }),
      makeEvent({
        id: 'ev-fe',
        kind: 'FAULT_ENDED',
        action: 'FILTER_DEGRADATION',
        targetEventId: 'f-1',
        simulatedMinute: 330,
      }),
    ];

    const items = deriveActionTimeline([], events, 340, false);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Fim: Degradação do Biofiltro',
      subtitle: 'Encerrada às 05h30',
    });
    expect(items[1]).toMatchObject({
      title: 'Degradação do Biofiltro',
      subtitle: 'Aplicada às 01h30',
    });
    expect(deriveEventMarkers(events)).toHaveLength(2);
  });
});
