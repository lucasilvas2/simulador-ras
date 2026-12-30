import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { RunAlert, RunEvent } from '../../../shared/api/types';
import type { RasStatus } from '../../../shared/domain/rasThresholds';
import { formatSimClock } from '../../../shared/domain/runTimelineLabels';
import { Card } from '../../../shared/ui/Card';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';
import {
  buildReportTimeline,
  formatMetricValue,
  type ReportTimelineCategory,
  type ReportTimelineItem,
} from '../utils/buildReportTimeline';

type TimelineFilter = 'ALL' | ReportTimelineCategory;

const FILTER_OPTIONS: { value: TimelineFilter; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'FAULT', label: 'Falhas' },
  { value: 'ALERT', label: 'Alertas' },
  { value: 'MEAL', label: 'Tratos' },
];

const SEVERITY_BORDER: Record<RasStatus, string> = {
  CRITICAL: 'border-status-critical-fg/50',
  WARNING: 'border-status-warning-fg/50',
  STABLE: 'border-status-stable-fg/40',
};

const SEVERITY_DOT: Record<RasStatus, string> = {
  CRITICAL: 'bg-status-critical-fg',
  WARNING: 'bg-status-warning-fg',
  STABLE: 'bg-status-stable-fg',
};

export interface ReportTimelineCardProps {
  events: RunEvent[];
  alerts: RunAlert[];
  className?: string;
}

function resolveDotClass(item: ReportTimelineItem): string {
  if (item.category === 'ALERT') {
    return SEVERITY_DOT[item.maxSeverity];
  }
  if (item.badgeStatus) {
    return SEVERITY_DOT[item.badgeStatus];
  }
  return 'bg-border-strong';
}

function resolveCardBorderClass(item: ReportTimelineItem): string {
  if (item.category === 'ALERT') {
    return SEVERITY_BORDER[item.maxSeverity];
  }
  if (item.badgeStatus) {
    return SEVERITY_BORDER[item.badgeStatus];
  }
  return 'border-border-default';
}

export function ReportTimelineCard({
  events,
  alerts,
  className,
}: ReportTimelineCardProps) {
  const [filter, setFilter] = useState<TimelineFilter>('ALL');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const items = useMemo(
    () => buildReportTimeline(events, alerts),
    [events, alerts]
  );

  const groupedCount = useMemo(
    () =>
      items.filter(
        (item) => item.category === 'ALERT' && item.occurrences.length > 1
      ).length,
    [items]
  );

  const filteredItems =
    filter === 'ALL'
      ? items
      : items.filter((item) => item.category === filter);

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <Card className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-text-primary">
          Linha do tempo (Causa &amp; Efeito)
        </h2>
        <span className="text-xs text-text-muted">
          {items.length} {items.length === 1 ? 'marco' : 'marcos'}
          {groupedCount > 0
            ? ` · ${groupedCount} ${groupedCount === 1 ? 'agrupado' : 'agrupados'}`
            : ''}
        </span>
      </div>

      <div
        role="group"
        aria-label="Filtrar linha do tempo"
        className="inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border border-border-default bg-bg-subtle p-0.5"
      >
        {FILTER_OPTIONS.map((option) => {
          const isActive = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilter(option.value)}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                isActive
                  ? 'bg-bg-surface text-text-primary shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {filteredItems.length === 0 ? (
        <p className="text-xs text-text-muted">
          {items.length === 0
            ? 'Nenhum evento ou alerta foi registrado durante esta simulação.'
            : 'Nenhum marco encontrado para este filtro.'}
        </p>
      ) : (
        <div className="max-h-[380px] overflow-y-auto pr-1">
          <ol className="relative space-y-2.5 pl-5 before:absolute before:bottom-3 before:left-[9px] before:top-3 before:w-px before:-translate-x-1/2 before:bg-border-default">
            {filteredItems.map((item) => {
            const isGroupedAlert =
              item.category === 'ALERT' && item.occurrences.length > 1;
            const isExpanded = Boolean(expandedIds[item.id]);
            const clockLabel = isGroupedAlert
              ? `${formatSimClock(item.startMinute)}–${formatSimClock(item.endMinute)}`
              : formatSimClock(item.minute);

            return (
              <li
                key={item.id}
                className={cn(
                  'relative space-y-1.5 rounded-lg border bg-bg-surface p-3',
                  resolveCardBorderClass(item)
                )}
              >
                <span
                  aria-hidden={true}
                  className={cn(
                    'absolute -left-[17px] top-4 h-2.5 w-2.5 rounded-full ring-2 ring-bg-surface',
                    resolveDotClass(item)
                  )}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-text-muted">
                    {clockLabel}
                  </span>

                  {item.category === 'ALERT' ? (
                    <StatusBadge status={item.maxSeverity} />
                  ) : item.badgeStatus ? (
                    <StatusBadge status={item.badgeStatus} label={item.badgeLabel} />
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-border-default bg-bg-subtle px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                      {item.badgeLabel}
                    </span>
                  )}
                </div>

                <p className="text-xs font-semibold text-text-primary">
                  {item.title}
                </p>
                <p className="text-xs text-text-secondary">{item.detail}</p>

                {isGroupedAlert && (
                  <div className="pt-1">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(item.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-default bg-bg-subtle px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
                    >
                      <span>{item.occurrences.length} ocorrências</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden={true} />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden={true} />
                      )}
                    </button>

                    {isExpanded && (
                      <ul className="mt-2 space-y-1 border-t border-border-default pt-2">
                        {item.occurrences.map((occ) => (
                          <li
                            key={occ.id}
                            className="flex items-center justify-between gap-2 text-xs text-text-secondary"
                          >
                            <span className="font-mono text-text-muted">
                              {formatSimClock(occ.minute)}
                            </span>
                            <span className="font-mono font-medium text-text-primary">
                              {formatMetricValue(occ.value, item.unit)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          </ol>
        </div>
      )}
    </Card>
  );
}
