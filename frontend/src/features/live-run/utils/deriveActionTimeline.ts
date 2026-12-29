import type { RunEvent, ScheduledFault } from '../../../shared/api/types';

export type ActionTimelineStatus =
  | 'SCHEDULED'
  | 'FIRING'
  | 'APPLIED'
  | 'CANCELLED';

export interface ActionTimelineItem {
  id: string;
  faultEventId: string | null;
  kind: string;
  title: string;
  subtitle: string;
  minute: number;
  status: ActionTimelineStatus;
  reversible: boolean;
  canCancel: boolean;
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
  return 'Evento operacional';
}

export function deriveActionTimeline(
  scheduledFaults: ScheduledFault[],
  events: RunEvent[],
  currentMinute: number,
  isTerminal: boolean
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
    items.push({
      id: `sched-${fid ?? `${fault.type}-${fault.startMinute}`}`,
      faultEventId: fid,
      kind: fault.type,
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
      canCancel: Boolean(fid) && isFuture && !isTerminal,
    });
  }

  for (const ev of events) {
    if (ev.status !== 'APPLIED') continue;
    if (INTERNAL_LIFECYCLE_KINDS.has(ev.kind)) continue;
    if (ev.action === 'CANCEL_SCHEDULED' || ev.kind === 'CANCEL_SCHEDULED') {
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
        ev.kind !== 'CANCEL_SCHEDULED'
    )
    .map((ev) => {
      const { kind, ended } = resolveEventKind(ev);
      const prefix = ended ? 'Fim: ' : '';
      return {
        minute: ev.simulatedMinute,
        label: `${formatSimClock(ev.simulatedMinute)} · ${prefix}${shortKindLabel(kind)}`,
        kind,
      };
    });
}
