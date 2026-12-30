import type { RunAlert, RunEvent } from '../../../shared/api/types';
import type { RasStatus } from '../../../shared/domain/rasThresholds';
import {
  INTERNAL_LIFECYCLE_KINDS,
  describeFaultTitle,
  formatAlertTitle,
  formatKg,
  formatMetricUnit,
  formatSimClock,
  resolveEventKind,
} from '../../../shared/domain/runTimelineLabels';

export type ReportTimelineCategory = 'FAULT' | 'ALERT' | 'MEAL';

export interface AlertOccurrence {
  id: string;
  minute: number;
  value: number;
  threshold: number;
  severity: RasStatus;
  message: string;
}

export interface ReportTimelineEventItem {
  id: string;
  category: 'FAULT' | 'MEAL';
  minute: number;
  title: string;
  detail: string;
  badgeLabel: string;
  badgeStatus?: RasStatus;
  isHypoxiaWarning?: boolean;
  ended?: boolean;
}

export interface ReportTimelineAlertItem {
  id: string;
  category: 'ALERT';
  minute: number;
  startMinute: number;
  endMinute: number;
  alertType: string;
  metric: string;
  unit: string;
  title: string;
  detail: string;
  peakValue: number;
  threshold: number;
  maxSeverity: RasStatus;
  occurrences: AlertOccurrence[];
}

export type ReportTimelineItem =
  | ReportTimelineEventItem
  | ReportTimelineAlertItem;

const SEVERITY_RANK: Record<RasStatus, number> = {
  STABLE: 0,
  WARNING: 1,
  CRITICAL: 2,
};

function alertSeverityToRasStatus(severity: string): RasStatus {
  const upper = severity.toUpperCase();
  if (upper === 'CRITICAL' || upper === 'ERROR') {
    return 'CRITICAL';
  }
  if (upper === 'WARNING' || upper === 'WARN') {
    return 'WARNING';
  }
  return 'STABLE';
}

function isCancellationMetaAction(ev: RunEvent): boolean {
  return (
    ev.kind === 'CANCEL_SCHEDULED' ||
    ev.action === 'CANCEL_SCHEDULED' ||
    ev.kind === 'CANCEL_NEXT_MEAL' ||
    ev.action === 'CANCEL_NEXT_MEAL'
  );
}

export function formatMetricValue(value: number, unit: string): string {
  const formatted = value.toFixed(2).replace('.', ',');
  return unit ? `${formatted} ${unit}` : formatted;
}

function mapEventToItem(ev: RunEvent): ReportTimelineEventItem {
  if (ev.kind === 'MEAL_FEED') {
    if (ev.status === 'CANCELLED') {
      return {
        id: `ev-${ev.id}`,
        category: 'MEAL',
        minute: ev.simulatedMinute,
        title: 'Trato Alimentar',
        detail: 'Cancelado por intervenção operacional',
        badgeLabel: 'Trato cancelado',
      };
    }

    const hypoxiaSkipped = Boolean(ev.details?.hypoxiaSkipped);
    return {
      id: `ev-${ev.id}`,
      category: 'MEAL',
      minute: ev.simulatedMinute,
      title: 'Trato Alimentar',
      detail: hypoxiaSkipped
        ? `Não ingerido (OD < 3,0 mg/L · sobra ${formatKg(ev.details?.uneatenFeedKg)} kg)`
        : `${formatKg(ev.details?.ingestedKg)} kg ingerido`,
      badgeLabel: hypoxiaSkipped ? 'Trato (hipóxia)' : 'Trato',
      badgeStatus: hypoxiaSkipped ? 'WARNING' : undefined,
      isHypoxiaWarning: hypoxiaSkipped,
    };
  }

  const { kind, ended } = resolveEventKind(ev);
  const baseTitle = describeFaultTitle(kind, ev.details);
  const title = ended ? `Fim: ${baseTitle}` : baseTitle;
  const reason = ev.reason?.trim();
  const fallbackDetail = ended
    ? 'Falha encerrada'
    : kind === 'RESTORE_AERATION'
      ? 'Aeração restabelecida'
      : 'Evento operacional aplicado';

  return {
    id: `ev-${ev.id}`,
    category: 'FAULT',
    minute: ev.simulatedMinute,
    title,
    detail: reason || fallbackDetail,
    badgeLabel: ended
      ? 'Encerrada'
      : kind === 'RESTORE_AERATION' || kind === 'INTERVENE'
        ? 'Intervenção'
        : 'Falha',
    badgeStatus: ended || kind === 'RESTORE_AERATION' ? 'STABLE' : 'WARNING',
    ended,
  };
}

type RawTimelineEntry =
  | { kind: 'EVENT'; minute: number; order: 0; event: RunEvent }
  | { kind: 'ALERT'; minute: number; order: 1; alert: RunAlert };

/**
 * Builds a chronological timeline of domain-relevant events and alerts,
 * omitting internal lifecycle/cancellation meta-actions and grouping
 * consecutive alerts of the same metric/type.
 */
export function buildReportTimeline(
  events: RunEvent[],
  alerts: RunAlert[]
): ReportTimelineItem[] {
  const entries: RawTimelineEntry[] = [];

  for (const ev of events) {
    if (INTERNAL_LIFECYCLE_KINDS.has(ev.kind) || isCancellationMetaAction(ev)) {
      continue;
    }
    entries.push({
      kind: 'EVENT',
      minute: ev.simulatedMinute,
      order: 0,
      event: ev,
    });
  }

  for (const al of alerts) {
    entries.push({
      kind: 'ALERT',
      minute: al.simulatedMinute,
      order: 1,
      alert: al,
    });
  }

  entries.sort((a, b) => {
    if (a.minute !== b.minute) {
      return a.minute - b.minute;
    }
    return a.order - b.order;
  });

  const timeline: ReportTimelineItem[] = [];

  for (const entry of entries) {
    if (entry.kind === 'EVENT') {
      timeline.push(mapEventToItem(entry.event));
      continue;
    }

    const al = entry.alert;
    const severity = alertSeverityToRasStatus(al.severity);
    const occurrence: AlertOccurrence = {
      id: al.id || al.eventId,
      minute: al.simulatedMinute,
      value: al.value,
      threshold: al.threshold,
      severity,
      message: al.message,
    };

    const prev = timeline[timeline.length - 1];
    if (
      prev &&
      prev.category === 'ALERT' &&
      prev.alertType === al.alertType &&
      prev.metric === al.metric
    ) {
      prev.occurrences.push(occurrence);
      prev.endMinute = al.simulatedMinute;
      const isLowThreshold = al.value < al.threshold;
      prev.peakValue = isLowThreshold
        ? Math.min(prev.peakValue, al.value)
        : Math.max(prev.peakValue, al.value);
      if (SEVERITY_RANK[severity] > SEVERITY_RANK[prev.maxSeverity]) {
        prev.maxSeverity = severity;
      }
      prev.detail = `Pico: ${formatMetricValue(prev.peakValue, prev.unit)} (limite: ${formatMetricValue(prev.threshold, prev.unit)}) · ${formatSimClock(prev.startMinute)}–${formatSimClock(prev.endMinute)}`;
      continue;
    }

    const unit = formatMetricUnit(al.metric);
    timeline.push({
      id: `al-${al.id}`,
      category: 'ALERT',
      minute: al.simulatedMinute,
      startMinute: al.simulatedMinute,
      endMinute: al.simulatedMinute,
      alertType: al.alertType,
      metric: al.metric,
      unit,
      title: formatAlertTitle(al.alertType, al.metric),
      detail: `Valor: ${formatMetricValue(al.value, unit)} (limite: ${formatMetricValue(al.threshold, unit)})`,
      peakValue: al.value,
      threshold: al.threshold,
      maxSeverity: severity,
      occurrences: [occurrence],
    });
  }

  return timeline;
}
