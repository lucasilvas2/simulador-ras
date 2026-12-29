import { useState } from 'react';
import { Ban, CheckCircle2, Clock, Loader2, X } from 'lucide-react';
import { runsApi } from '../../../shared/api/runsApi';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { cn } from '../../../shared/ui/cn';
import {
  formatSimClock,
  type ActionTimelineItem,
  type ActionTimelineStatus,
} from '../utils/deriveActionTimeline';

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

function StatusIcon({ status }: { status: ActionTimelineStatus }) {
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

export function ActionTimelineCard({
  runId,
  items,
  rejectionError,
  className,
}: ActionTimelineCardProps) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const displayedError = errorMessage ?? rejectionError;

  async function handleCancel(faultEventId: string) {
    setErrorMessage(null);
    setCancellingId(faultEventId);
    try {
      await runsApi.intervene(runId, {
        action: 'CANCEL_SCHEDULED',
        targetEventId: faultEventId,
      });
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

      {displayedError && (
        <p
          role="alert"
          className="rounded-lg border border-status-critical-fg/30 bg-status-critical-bg px-3 py-2 text-xs font-medium text-status-critical-fg"
        >
          {displayedError}
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-xs text-text-muted">
          Nenhuma ação agendada ou aplicada até o momento.
        </p>
      ) : (
        <ul className="space-y-2.5 overflow-y-auto pr-1">
          {items.map((item) => {
            const st = STATUS_STYLE[item.status];
            const isBusy =
              item.faultEventId !== null && cancellingId === item.faultEventId;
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
                    <StatusIcon status={item.status} />
                    <span>
                      {st.badgeText} · {formatSimClock(item.minute)}
                    </span>
                  </span>

                  {item.canCancel && item.faultEventId && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleCancel(item.faultEventId!)}
                      className="h-7 px-2 text-xs"
                    >
                      <X className="h-3 w-3" aria-hidden={true} />
                      <span>{isBusy ? 'Cancelando...' : 'Cancelar'}</span>
                    </Button>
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
}
