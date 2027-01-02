import { memo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  X,
} from 'lucide-react';
import { runsApi } from '../../../shared/api/runsApi';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { cn } from '../../../shared/ui/cn';
import {
  formatSimClock,
  type ActionTimelineCategory,
  type ActionTimelineItem,
  type ActionTimelineStatus,
} from '../utils/deriveActionTimeline';

type TimelineFilter = 'ALL' | ActionTimelineCategory;

const FILTER_OPTIONS: { value: TimelineFilter; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'FAULT', label: 'Falhas' },
  { value: 'MEAL', label: 'Tratos' },
];

export interface ActionTimelineCardProps {
  runId: string;
  items: ActionTimelineItem[];
  rejectionError?: string | null;
  className?: string;
}

const STATUS_STYLE: Record<
  ActionTimelineStatus,
  { border: string; bg: string; badgeText: string; badgeColor: string }
> = {
  SCHEDULED: {
    border: 'border-status-warning-fg/40',
    bg: 'bg-status-warning-bg',
    badgeText: 'Agendada',
    badgeColor: 'text-status-warning-fg',
  },
  FIRING: {
    border: 'border-status-warning-fg/60',
    bg: 'bg-status-warning-bg',
    badgeText: 'Disparando...',
    badgeColor: 'text-status-warning-fg',
  },
  APPLIED: {
    border: 'border-brand-primary/40',
    bg: 'bg-brand-subtle',
    badgeText: 'Aplicada',
    badgeColor: 'text-brand-primary',
  },
  CANCELLED: {
    border: 'border-border-default',
    bg: 'bg-bg-subtle',
    badgeText: 'Cancelada',
    badgeColor: 'text-text-muted',
  },
};

function resolveItemStyle(item: ActionTimelineItem) {
  if (item.isHypoxiaWarning) {
    return {
      border: 'border-status-warning-fg/50',
      bg: 'bg-status-warning-bg',
      badgeText: STATUS_STYLE[item.status].badgeText,
      badgeColor: 'text-status-warning-fg',
    };
  }
  if (item.category === 'MEAL' && item.status === 'APPLIED') {
    return {
      border: 'border-border-default',
      bg: 'bg-bg-surface',
      badgeText: STATUS_STYLE.APPLIED.badgeText,
      badgeColor: 'text-text-secondary',
    };
  }
  return STATUS_STYLE[item.status];
}

function StatusIcon({
  status,
  isHypoxiaWarning,
}: {
  status: ActionTimelineStatus;
  isHypoxiaWarning?: boolean;
}) {
  if (isHypoxiaWarning) {
    return <AlertTriangle className="h-3.5 w-3.5" aria-hidden={true} />;
  }
  if (status === 'SCHEDULED') {
    return <Clock className="h-3.5 w-3.5" aria-hidden={true} />;
  }
  if (status === 'FIRING') {
    return <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />;
  }
  if (status === 'APPLIED') {
    return <CheckCircle2 className="h-3.5 w-3.5" aria-hidden={true} />;
  }
  return <Ban className="h-3.5 w-3.5" aria-hidden={true} />;
}

export const ActionTimelineCard = memo(function ActionTimelineCard({
  runId,
  items,
  rejectionError,
  className,
}: ActionTimelineCardProps) {
  const [filter, setFilter] = useState<TimelineFilter>('ALL');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const displayedError = errorMessage ?? rejectionError;

  const filteredItems =
    filter === 'ALL'
      ? items
      : items.filter((item) => item.category === filter);

  async function handleCancel(item: ActionTimelineItem) {
    setErrorMessage(null);
    setCancellingId(item.id);
    try {
      if (item.cancelAction === 'CANCEL_NEXT_MEAL') {
        await runsApi.intervene(runId, {
          action: 'CANCEL_NEXT_MEAL',
          eventType: 'MEAL_FEED',
        });
      } else if (item.faultEventId) {
        await runsApi.intervene(runId, {
          action: 'CANCEL_SCHEDULED',
          targetEventId: item.faultEventId,
        });
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao cancelar ação agendada.'
      );
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <Card className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">
          Linha do Tempo de Ações
        </h2>
        <span className="text-xs text-text-muted">
          {items.filter((i) => i.status === 'SCHEDULED').length} agendada(s)
        </span>
      </div>

      <div
        role="group"
        aria-label="Filtrar linha do tempo"
        className="inline-flex w-fit items-center gap-1 rounded-lg border border-border-default bg-bg-subtle p-0.5"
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
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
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

      {displayedError && (
        <p
          role="alert"
          className="rounded-lg border border-status-critical-fg/30 bg-status-critical-bg px-3 py-2 text-xs font-medium text-status-critical-fg"
        >
          {displayedError}
        </p>
      )}

      {filteredItems.length === 0 ? (
        <p className="text-xs text-text-muted">
          {items.length === 0
            ? 'Nenhuma ação agendada ou aplicada até o momento.'
            : 'Nenhuma ação encontrada para este filtro.'}
        </p>
      ) : (
        <ul className="space-y-2.5 overflow-y-auto pr-1">
          {filteredItems.map((item) => {
            const st = resolveItemStyle(item);
            const isBusy = cancellingId === item.id;
            const showCancelButton =
              !item.isCancelConfirmed &&
              item.canCancel &&
              (item.cancelAction === 'CANCEL_NEXT_MEAL' ||
                item.faultEventId !== null);

            return (
              <li
                key={item.id}
                className={cn(
                  'space-y-1.5 rounded-lg border p-3',
                  st.border,
                  st.bg
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 font-mono text-xs font-semibold',
                      st.badgeColor
                    )}
                  >
                    <StatusIcon
                      status={item.status}
                      isHypoxiaWarning={item.isHypoxiaWarning}
                    />
                    <span>
                      {st.badgeText} · {formatSimClock(item.minute)}
                    </span>
                  </span>

                  {item.isCancelConfirmed ? (
                    <span className="inline-flex items-center rounded-md border border-border-default bg-bg-surface px-2 py-0.5 text-xs font-medium text-text-secondary">
                      Cancelamento confirmado
                    </span>
                  ) : (
                    showCancelButton && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleCancel(item)}
                        className="h-7 px-2 text-xs"
                      >
                        <X className="h-3 w-3" aria-hidden={true} />
                        <span>{isBusy ? 'Cancelando...' : 'Cancelar'}</span>
                      </Button>
                    )
                  )}
                </div>

                <p className="text-xs font-semibold text-text-primary">
                  {item.title}
                </p>
                <p className="text-xs text-text-secondary">{item.subtitle}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
});
