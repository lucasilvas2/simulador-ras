import type { RunEvent } from '../api/types';
import {
  INTERNAL_LIFECYCLE_KINDS,
  formatSimClock,
  resolveEventKind,
  shortKindLabel,
} from '../domain/runTimelineLabels';

export interface FaultWindow {
  startMinute: number;
  endMinute: number;
  label: string;
}

export interface TelemetryEventMarker {
  minute: number;
  label: string;
  kind: string;
}

/**
 * Derives aeration outage windows from applied run events up to `currentMinute`.
 */
export function deriveFaultWindows(
  events: RunEvent[],
  currentMinute: number
): FaultWindow[] {
  const windows: FaultWindow[] = [];
  let openAerationStart: number | null = null;
  let openAerationDuration: number | null = null;

  for (const ev of events) {
    if (ev.status !== 'APPLIED') continue;
    const isAerationStart =
      ev.kind === 'AERATION_OFF' ||
      (ev.kind === 'FAULT_STARTED' && ev.action === 'AERATION_OFF');
    const isAerationEnd =
      ev.action === 'RESTORE_AERATION' ||
      ev.kind === 'RESTORE_AERATION' ||
      (ev.kind === 'FAULT_ENDED' && ev.action === 'AERATION_OFF');

    if (isAerationStart) {
      openAerationStart = ev.simulatedMinute;
      openAerationDuration =
        typeof ev.details.durationMinutes === 'number'
          ? ev.details.durationMinutes
          : null;
    } else if (isAerationEnd && openAerationStart !== null) {
      windows.push({
        startMinute: openAerationStart,
        endMinute: Math.max(openAerationStart + 1, ev.simulatedMinute),
        label: '⚡ Queda de Energia',
      });
      openAerationStart = null;
      openAerationDuration = null;
    }
  }

  if (openAerationStart !== null) {
    const endMinute =
      openAerationDuration !== null
        ? Math.min(
            Math.max(currentMinute, openAerationStart + 1),
            openAerationStart + openAerationDuration
          )
        : Math.max(currentMinute, openAerationStart + 1);
    windows.push({
      startMinute: openAerationStart,
      endMinute,
      label: '⚡ Queda de Energia',
    });
  }

  return windows;
}

/**
 * Derives chart reference markers from applied run events, filtering internal lifecycle events.
 */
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
