import type {
  BatchConfig,
  RunEvent,
  ScheduledFault,
} from '../../../shared/api/types';

export type ActionTimelineStatus =
  | 'SCHEDULED'
  | 'FIRING'
  | 'APPLIED'
  | 'CANCELLED';

export type ActionTimelineCategory = 'FAULT' | 'MEAL';

export interface ActionTimelineItem {
  id: string;
  faultEventId: string | null;
  kind: string;
  category: ActionTimelineCategory;
  title: string;
  subtitle: string;
  minute: number;
  status: ActionTimelineStatus;
  reversible: boolean;
  canCancel: boolean;
  cancelAction?: 'CANCEL_SCHEDULED' | 'CANCEL_NEXT_MEAL';
  isHypoxiaWarning?: boolean;
  isCancelConfirmed?: boolean;
}

export interface TelemetryEventMarker {
  minute: number;
  label: string;
  kind: string;
}

const INTERNAL_LIFECYCLE_KINDS = new Set([
  'RUN_STARTED',
  'RUN_PAUSED',
  'RUN_RESUMED',
  'RUN_COMPLETED',
  'RUN_STOPPED',
  'RUN_FAILED',
  'CONTROL',
]);

export function formatSimClock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}h${mins.toString().padStart(2, '0')}`;
}

function describeFaultTitle(
  kind: string,
  details?: Record<string, unknown>
): string {
  if (kind === 'AERATION_OFF') {
    const dur =
      typeof details?.durationMinutes === 'number'
        ? ` (${details.durationMinutes} min)`
        : '';
    return `Queda de Energia${dur}`;
  }
  if (kind === 'RESTORE_AERATION') {
    return 'Aeração religada';
  }
  if (kind === 'TEMP_CHANGE') {
    const temp =
      typeof details?.targetTempCelsius === 'number'
        ? ` → ${details.targetTempCelsius.toFixed(1).replace('.', ',')} °C`
        : '';
    return `Alteração Térmica${temp}`;
  }
  if (kind === 'OVERFEEDING') {
    const kg =
      typeof details?.extraFeedKg === 'number'
        ? ` (+${details.extraFeedKg.toFixed(1).replace('.', ',')} kg)`
        : '';
    return `Superalimentação${kg}`;
  }
  if (kind === 'FILTER_DEGRADATION') {
    return 'Degradação do Biofiltro';
  }
  if (kind === 'INTERVENE') {
    return 'Intervenção operacional';
  }
  return kind;
}

function resolveEventKind(ev: RunEvent): { kind: string; ended: boolean } {
  if (ev.kind === 'FAULT_STARTED') {
    return { kind: ev.action || ev.kind, ended: false };
  }
  if (ev.kind === 'FAULT_ENDED') {
    return { kind: ev.action || ev.kind, ended: true };
  }
  if (ev.action === 'RESTORE_AERATION') {
    return { kind: 'RESTORE_AERATION', ended: false };
  }
  return { kind: ev.kind, ended: false };
}
function shortKindLabel(kind: string): string {
  if (kind === 'AERATION_OFF') return 'Aeração desligada';
  if (kind === 'RESTORE_AERATION') return 'Aeração religada';
  if (kind === 'TEMP_CHANGE') return 'Alteração térmica';
  if (kind === 'OVERFEEDING') return 'Superalimentação';
  if (kind === 'FILTER_DEGRADATION') return 'Degradação do Biofiltro';
  if (kind === 'INTERVENE') return 'Intervenção operacional';
  return 'Evento operacional';
}

const DEFAULT_MEAL_WINDOW_START_MIN = 420; // 07h00
const DEFAULT_MEAL_WINDOW_END_MIN = 1140; // 19h00
const DEFAULT_SINGLE_MEAL_MIN = 720; // 12h00

export function resolveMealMinutesOfDay(
  feedMealsPerDay: number,
  mealMinutesOfDay?: number[] | null
): number[] {
  if (mealMinutesOfDay && mealMinutesOfDay.length > 0) {
    const seen = new Set<number>();
    const resolved: number[] = [];
    for (const m of mealMinutesOfDay) {
      if (m < 0 || m >= 1440 || seen.has(m)) continue;
      seen.add(m);
      resolved.push(m);
    }
    if (resolved.length > 0) {
      return resolved.sort((a, b) => a - b);
    }
  }

  const meals = feedMealsPerDay <= 0 ? 1 : feedMealsPerDay;
  if (meals === 1) {
    return [DEFAULT_SINGLE_MEAL_MIN];
  }

  const span = DEFAULT_MEAL_WINDOW_END_MIN - DEFAULT_MEAL_WINDOW_START_MIN;
  const resolved: number[] = [];
  for (let i = 0; i < meals; i += 1) {
    resolved.push(
      DEFAULT_MEAL_WINDOW_START_MIN + Math.floor((i * span) / (meals - 1))
    );
  }
  return resolved;
}

function formatKg(value: unknown): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return num.toFixed(2).replace('.', ',');
}

function deriveUpcomingMeals(
  batch: BatchConfig,
  currentMinute: number,
  durationSimulatedMinutes: number,
  events: RunEvent[],
  isTerminal: boolean
): ActionTimelineItem[] {
  if (durationSimulatedMinutes <= 0) return [];

  const mealMinutes = resolveMealMinutesOfDay(
    batch.feedMealsPerDay,
    batch.mealMinutesOfDay
  );
  if (mealMinutes.length === 0) return [];

  const emittedMealMinutes = new Set<number>();
  for (const ev of events) {
    if (
      ev.kind === 'MEAL_FEED' &&
      (ev.status === 'APPLIED' || ev.status === 'CANCELLED')
    ) {
      emittedMealMinutes.add(ev.simulatedMinute);
    }
  }

  const upcoming: Array<{
    simMin: number;
    indexInDay: number;
    totalPerDay: number;
    day: number;
  }> = [];

  for (let day = 0; day * 1440 <= durationSimulatedMinutes; day += 1) {
    for (let idx = 0; idx < mealMinutes.length; idx += 1) {
      const simMin = day * 1440 + mealMinutes[idx];
      if (simMin > durationSimulatedMinutes) break;
      if (simMin >= currentMinute && !emittedMealMinutes.has(simMin)) {
        upcoming.push({
          simMin,
          indexInDay: idx + 1,
          totalPerDay: mealMinutes.length,
          day,
        });
      }
    }
  }

  if (upcoming.length === 0) return [];

  const next = upcoming[0];
  const isCancelConfirmed = events.some(
    (ev) =>
      ev.kind === 'INTERVENTION' &&
      ev.action === 'CANCEL_NEXT_MEAL' &&
      ev.status === 'APPLIED' &&
      ev.details?.nextMealSimulatedMinute === next.simMin
  );

  const sameDayRemaining = upcoming
    .slice(1)
    .filter((m) => m.day === next.day);
  const summary =
    sameDayRemaining.length > 0
      ? `+ ${sameDayRemaining.length} trato${sameDayRemaining.length > 1 ? 's' : ''} hoje: ${sameDayRemaining.map((m) => formatSimClock(m.simMin)).join(', ')}`
      : upcoming.length > 1
        ? `+ ${upcoming.length - 1} trato${upcoming.length - 1 > 1 ? 's' : ''} previsto${upcoming.length - 1 > 1 ? 's' : ''}`
        : 'Último trato previsto';

  const canCancel = !isTerminal && !isCancelConfirmed;

  return [
    {
      id: `next-meal-${next.simMin}`,
      faultEventId: null,
      kind: 'MEAL_FEED',
      category: 'MEAL',
      title: `Próx. Trato (${next.indexInDay}/${next.totalPerDay})`,
      subtitle: `${formatSimClock(next.simMin)} · ${summary}`,
      minute: next.simMin,
      status: 'SCHEDULED',
      reversible: false,
      canCancel,
      cancelAction: 'CANCEL_NEXT_MEAL',
      ...(isCancelConfirmed ? { isCancelConfirmed: true } : {}),
    },
  ];
}

export function deriveActionTimeline(
  scheduledFaults: ScheduledFault[],
  events: RunEvent[],
  currentMinute: number,
  isTerminal: boolean,
  mealContext?: {
    batch?: BatchConfig | null;
    durationSimulatedMinutes?: number;
  }
): ActionTimelineItem[] {
  const cancelledIds = new Set<string>();
  const appliedByTarget = new Set<string>();

  for (const ev of events) {
    if (ev.status !== 'APPLIED') continue;
    if (
      (ev.action === 'CANCEL_SCHEDULED' || ev.kind === 'CANCEL_SCHEDULED') &&
      ev.targetEventId
    ) {
      cancelledIds.add(ev.targetEventId);
    } else if (ev.targetEventId) {
      appliedByTarget.add(ev.targetEventId);
    }
  }

  const items: ActionTimelineItem[] = [];

  for (const fault of scheduledFaults) {
    const fid = fault.faultEventId ?? null;
    if (fid && cancelledIds.has(fid)) {
      items.push({
        id: `cancelled-${fid}`,
        faultEventId: fid,
        kind: fault.type,
        category: 'FAULT',
        title: describeFaultTitle(fault.type, {
          durationMinutes: fault.durationMinutes,
          ...(fault.params ?? {}),
        }),
        subtitle: `Prevista para ${formatSimClock(fault.startMinute)} · Cancelada antes do disparo`,
        minute: fault.startMinute,
        status: 'CANCELLED',
        reversible: false,
        canCancel: false,
      });
      continue;
    }

    const matchingApplied = events.find(
      (ev) =>
        ev.status === 'APPLIED' &&
        ev.kind === fault.type &&
        ((fid && ev.targetEventId === fid) ||
          ev.simulatedMinute === fault.startMinute)
    );
    if (matchingApplied || (fid && appliedByTarget.has(fid))) {
      continue;
    }

    const isFuture = fault.startMinute > currentMinute;
    const diff = Math.max(0, fault.startMinute - currentMinute);
    const canCancel = Boolean(fid) && isFuture && !isTerminal;
    items.push({
      id: `sched-${fid ?? `${fault.type}-${fault.startMinute}`}`,
      faultEventId: fid,
      kind: fault.type,
      category: 'FAULT',
      title: describeFaultTitle(fault.type, {
        durationMinutes: fault.durationMinutes,
        ...(fault.params ?? {}),
      }),
      subtitle: isFuture
        ? `Agendada p/ ${formatSimClock(fault.startMinute)} (em ${diff} min)`
        : 'Disparando no motor...',
      minute: fault.startMinute,
      status: isFuture ? 'SCHEDULED' : 'FIRING',
      reversible: fault.type !== 'OVERFEEDING',
      canCancel,
      ...(canCancel ? { cancelAction: 'CANCEL_SCHEDULED' as const } : {}),
    });
  }

  if (mealContext?.batch && typeof mealContext.durationSimulatedMinutes === 'number') {
    items.push(
      ...deriveUpcomingMeals(
        mealContext.batch,
        currentMinute,
        mealContext.durationSimulatedMinutes,
        events,
        isTerminal
      )
    );
  }

  for (const ev of events) {
    if (ev.kind === 'MEAL_FEED' && ev.status === 'CANCELLED') {
      items.push({
        id: `cancelled-meal-${ev.eventId || ev.id}`,
        faultEventId: ev.targetEventId,
        kind: 'MEAL_FEED',
        category: 'MEAL',
        title: 'Trato Alimentar',
        subtitle: `Cancelado às ${formatSimClock(ev.simulatedMinute)} · Cancelado por intervenção`,
        minute: ev.simulatedMinute,
        status: 'CANCELLED',
        reversible: false,
        canCancel: false,
      });
      continue;
    }

    if (ev.status !== 'APPLIED') continue;
    if (INTERNAL_LIFECYCLE_KINDS.has(ev.kind)) continue;
    if (ev.action === 'CANCEL_SCHEDULED' || ev.kind === 'CANCEL_SCHEDULED') {
      continue;
    }
    if (ev.kind === 'INTERVENTION' && ev.action === 'CANCEL_NEXT_MEAL') {
      continue;
    }

    if (ev.kind === 'MEAL_FEED') {
      const hypoxiaSkipped = Boolean(ev.details?.hypoxiaSkipped);
      items.push({
        id: `applied-${ev.eventId || ev.id}`,
        faultEventId: ev.targetEventId,
        kind: 'MEAL_FEED',
        category: 'MEAL',
        title: 'Trato Alimentar',
        subtitle: hypoxiaSkipped
          ? `Aplicado às ${formatSimClock(ev.simulatedMinute)} · Não ingerido (OD < 3,0 mg/L · sobra ${formatKg(ev.details?.uneatenFeedKg)} kg)`
          : `Aplicado às ${formatSimClock(ev.simulatedMinute)} · ${formatKg(ev.details?.ingestedKg)} kg ingerido`,
        minute: ev.simulatedMinute,
        status: 'APPLIED',
        reversible: false,
        canCancel: false,
        isHypoxiaWarning: hypoxiaSkipped,
      });
      continue;
    }

    const { kind, ended } = resolveEventKind(ev);
    const reversible =
      !ended && (kind === 'AERATION_OFF' || kind === 'TEMP_CHANGE');
    const baseTitle = describeFaultTitle(kind, ev.details);
    const title = ended ? `Fim: ${baseTitle}` : baseTitle;
    items.push({
      id: `applied-${ev.eventId || ev.id}`,
      faultEventId: ev.targetEventId,
      kind,
      category: 'FAULT',
      title,
      subtitle: ended
        ? `Encerrada às ${formatSimClock(ev.simulatedMinute)}`
        : reversible
          ? `Aplicada às ${formatSimClock(ev.simulatedMinute)} · Reversível`
          : kind === 'OVERFEEDING'
            ? `Aplicada às ${formatSimClock(ev.simulatedMinute)} · Irreversível`
            : `Aplicada às ${formatSimClock(ev.simulatedMinute)}`,
      minute: ev.simulatedMinute,
      status: 'APPLIED',
      reversible,
      canCancel: false,
    });
  }

  const priority: Record<ActionTimelineStatus, number> = {
    FIRING: 0,
    SCHEDULED: 1,
    APPLIED: 2,
    CANCELLED: 3,
  };

  return items.sort((a, b) => {
    const pDiff = priority[a.status] - priority[b.status];
    if (pDiff !== 0) return pDiff;
    if (a.status === 'SCHEDULED') return a.minute - b.minute;
    return b.minute - a.minute;
  });
}

export function deriveEventMarkers(events: RunEvent[]): TelemetryEventMarker[] {
  return events
    .filter(
      (ev) =>
        ev.status === 'APPLIED' &&
        !INTERNAL_LIFECYCLE_KINDS.has(ev.kind) &&
        ev.action !== 'CANCEL_SCHEDULED' &&
        ev.kind !== 'CANCEL_SCHEDULED' &&
        !(ev.kind === 'INTERVENTION' && ev.action === 'CANCEL_NEXT_MEAL')
    )
    .map((ev) => {
      if (ev.kind === 'MEAL_FEED') {
        const hypoxiaSkipped = Boolean(ev.details?.hypoxiaSkipped);
        return {
          minute: ev.simulatedMinute,
          label: `🍽️ ${formatSimClock(ev.simulatedMinute)}`,
          kind: hypoxiaSkipped ? 'MEAL_FEED_HYPOXIA' : 'MEAL_FEED',
        };
      }
      const { kind, ended } = resolveEventKind(ev);
      const prefix = ended ? 'Fim: ' : '';
      return {
        minute: ev.simulatedMinute,
        label: `${formatSimClock(ev.simulatedMinute)} · ${prefix}${shortKindLabel(kind)}`,
        kind,
      };
    });
}
