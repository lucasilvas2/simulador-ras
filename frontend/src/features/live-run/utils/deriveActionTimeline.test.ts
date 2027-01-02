import { describe, expect, it } from 'vitest';
import type { RunEvent, ScheduledFault } from '../../../shared/api/types';
import {
  deriveActionTimeline,
  deriveEventMarkers,
  getNextTimelineBoundaryMinute,
  resolveMealMinutesOfDay,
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

describe('resolveMealMinutesOfDay', () => {
  it('resolve janela diurna padrão 07:00–19:00 para 1, 2 e 4 tratos', () => {
    expect(resolveMealMinutesOfDay(1)).toEqual([720]);
    expect(resolveMealMinutesOfDay(2)).toEqual([420, 1140]);
    expect(resolveMealMinutesOfDay(4)).toEqual([420, 660, 900, 1140]);
  });

  it('usa mealMinutesOfDay explícito ordenado e sem duplicatas/inválidos', () => {
    expect(resolveMealMinutesOfDay(4, [960, 480, 480, -10, 1440])).toEqual([
      480, 960,
    ]);
  });
});

describe('deriveActionTimeline — MEAL_FEED e agenda discreta', () => {
  const baseBatch = {
    fishCount: 2000,
    initialAvgWeightGrams: 500,
    waterTempCelsius: 28,
    ph: 7.2,
    alkalinityMgLCaCO3: 100,
    dailyFeedRatePercent: 2.0,
    feedMealsPerDay: 4,
    proteinPercent: 32,
  };

  it('mostra apenas o próximo trato futuro com resumo dos demais na janela padrão 07:00–19:00', () => {
    const items = deriveActionTimeline([], [], 400, false, {
      batch: baseBatch,
      durationSimulatedMinutes: 1440,
    });

    const mealItems = items.filter((i) => i.category === 'MEAL');
    expect(mealItems).toHaveLength(1);
    expect(mealItems[0].minute).toBe(420); // 07h00
    expect(mealItems[0].status).toBe('SCHEDULED');
    expect(mealItems[0].canCancel).toBe(true);
    expect(mealItems[0].cancelAction).toBe('CANCEL_NEXT_MEAL');
    expect(mealItems[0].subtitle).toContain('11h00');
    expect(mealItems[0].subtitle).toContain('15h00');
    expect(mealItems[0].subtitle).toContain('19h00');
  });

  it('usa mealMinutesOfDay explícito e marca isCancelConfirmed quando CANCEL_NEXT_MEAL já foi aplicado', () => {
    const cancelEvent: RunEvent = {
      id: 'ev-cancel-meal',
      eventId: 'ev-cancel-meal',
      runId: 'run-1',
      simulatedMinute: 350,
      kind: 'INTERVENTION',
      action: 'CANCEL_NEXT_MEAL',
      targetEventId: null,
      status: 'APPLIED',
      reason: null,
      details: { nextMealSimulatedMinute: 480, nextMealMinuteOfDay: 480 },
      occurredAt: '2026-12-29T10:00:00Z',
    };

    const items = deriveActionTimeline([], [cancelEvent], 360, false, {
      batch: { ...baseBatch, feedMealsPerDay: 2, mealMinutesOfDay: [480, 960] },
      durationSimulatedMinutes: 1440,
    });

    const nextMeal = items.find(
      (i) => i.kind === 'MEAL_FEED' && i.status === 'SCHEDULED'
    );
    expect(nextMeal).toBeDefined();
    expect(nextMeal?.minute).toBe(480);
    expect(nextMeal?.canCancel).toBe(false);
    expect(nextMeal?.isCancelConfirmed).toBe(true);
  });

  it('mapeia MEAL_FEED APPLIED com hypoxiaSkipped e CANCELLED corretamente', () => {
    const appliedHypoxia: RunEvent = {
      id: 'ev-m1',
      eventId: 'ev-m1',
      runId: 'run-1',
      simulatedMinute: 420,
      kind: 'MEAL_FEED',
      action: 'SCHEDULED_MEAL',
      targetEventId: null,
      status: 'APPLIED',
      reason: null,
      details: {
        minuteOfDay: 420,
        plannedFeedKg: 0.45,
        ingestedKg: 0,
        uneatenFeedKg: 0.45,
        odMgL: 2.7,
        hypoxiaSkipped: true,
      },
      occurredAt: '2026-12-29T10:00:00Z',
    };

    const cancelledMeal: RunEvent = {
      id: 'ev-m2',
      eventId: 'ev-m2',
      runId: 'run-1',
      simulatedMinute: 660,
      kind: 'MEAL_FEED',
      action: 'SCHEDULED_MEAL',
      targetEventId: null,
      status: 'CANCELLED',
      reason: 'CANCELLED_BY_INTERVENTION',
      details: { minuteOfDay: 660, plannedFeedKg: 0.45 },
      occurredAt: '2026-12-29T11:00:00Z',
    };

    const items = deriveActionTimeline(
      [],
      [appliedHypoxia, cancelledMeal],
      700,
      false
    );
    const hypoxiaItem = items.find((i) => i.id === 'applied-ev-m1');
    expect(hypoxiaItem?.status).toBe('APPLIED');
    expect(hypoxiaItem?.category).toBe('MEAL');
    expect(hypoxiaItem?.isHypoxiaWarning).toBe(true);
    expect(hypoxiaItem?.subtitle).toContain('OD < 3,0 mg/L');

    const cancelledItem = items.find((i) => i.id === 'cancelled-meal-ev-m2');
    expect(cancelledItem?.status).toBe('CANCELLED');
    expect(cancelledItem?.category).toBe('MEAL');
  });

  it('inclui MEAL_FEED e MEAL_FEED_HYPOXIA em deriveEventMarkers', () => {
    const evOk: RunEvent = {
      id: 'm1',
      eventId: 'm1',
      runId: 'run-1',
      simulatedMinute: 420,
      kind: 'MEAL_FEED',
      action: 'SCHEDULED_MEAL',
      targetEventId: null,
      status: 'APPLIED',
      reason: null,
      details: { hypoxiaSkipped: false },
      occurredAt: '2026-12-29T10:00:00Z',
    };
    const evHyp: RunEvent = {
      ...evOk,
      id: 'm2',
      eventId: 'm2',
      simulatedMinute: 660,
      details: { hypoxiaSkipped: true },
    };

    const markers = deriveEventMarkers([evOk, evHyp]);
    expect(markers).toEqual([
      { minute: 420, label: '🍽️ 07h00', kind: 'MEAL_FEED' },
      { minute: 660, label: '🍽️ 11h00', kind: 'MEAL_FEED_HYPOXIA' },
    ]);
  });

  it('traduz evento legado INTERVENE para rótulo legível em português', () => {
    const legacyIntervene: RunEvent = {
      id: 'ev-leg',
      eventId: 'ev-leg',
      runId: 'run-1',
      simulatedMinute: 6,
      kind: 'INTERVENE',
      action: 'INJECT',
      targetEventId: null,
      status: 'APPLIED',
      reason: null,
      details: {},
      occurredAt: '2026-12-29T19:15:00Z',
    };

    const items = deriveActionTimeline([], [legacyIntervene], 10, false);
    expect(items[0].title).toBe('Intervenção operacional');
  });
});

describe('getNextTimelineBoundaryMinute', () => {
  it('returns the earliest future scheduled fault or upcoming meal minute', () => {
    const boundary = getNextTimelineBoundaryMinute(
      [
        { faultEventId: 'f1', type: 'AERATION_OFF', startMinute: 180, durationMinutes: 30 },
        { faultEventId: 'f2', type: 'TEMP_CHANGE', startMinute: 300 },
      ],
      [],
      {
        fishCount: 1000,
        initialAvgWeightGrams: 500,
        waterTempCelsius: 28,
        ph: 7.2,
        alkalinityMgLCaCO3: 80,
        dailyFeedRatePercent: 3,
        feedMealsPerDay: 2,
        proteinPercent: 32,
      },
      1440,
      60
    );

    expect(boundary).toBe(180);
  });

  it('returns Infinity when no future faults or meals remain', () => {
    const boundary = getNextTimelineBoundaryMinute([], [], null, 1440, 1400);
    expect(boundary).toBe(Infinity);
  });

  it('formats scheduled fault subtitle without continuous minute countdown', () => {
    const items = deriveActionTimeline(
      [{ faultEventId: 'f1', type: 'AERATION_OFF', startMinute: 180, durationMinutes: 30 }],
      [],
      60,
      false
    );
    expect(items[0].subtitle).toBe('Agendada p/ 03h00');
  });
});
