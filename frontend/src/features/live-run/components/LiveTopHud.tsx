import { memo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, WifiOff } from 'lucide-react';
import type { RunStatus } from '../../../shared/api/types';
import type { RasStatus } from '../../../shared/domain/rasThresholds';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { formatSimClock } from '../utils/deriveActionTimeline';
import { type ControlAction, TemporalControls } from './TemporalControls';

export interface LiveTopHudProps {
  runId: string;
  title: string;
  topBarStatus: RasStatus | null;
  topBarLabel: string | null;
  verb: string;
  currentMinute: number;
  plannedMinutes: number;
  speedMultiplier: number;
  nextScheduled: { minute: number; title: string } | null;
  status: RunStatus | null;
  error: string | null;
  isReconnecting: boolean;
  isFinished: boolean;
  onControlSuccess: (action: ControlAction, nextSpeed?: number) => void;
}

export const LiveTopHud = memo(function LiveTopHud({
  runId,
  title,
  topBarStatus,
  topBarLabel,
  verb,
  currentMinute,
  plannedMinutes,
  speedMultiplier,
  nextScheduled,
  status,
  error,
  isReconnecting,
  isFinished,
  onControlSuccess,
}: LiveTopHudProps) {
  const progressPct =
    plannedMinutes > 0
      ? Math.min(100, Math.round((currentMinute / plannedMinutes) * 100))
      : 0;

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-base font-semibold text-text-primary">
              {title}
            </h1>
            {topBarStatus && (
              <StatusBadge
                status={topBarStatus}
                label={topBarLabel ?? undefined}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-xs text-text-secondary">
              {verb} · {formatSimClock(currentMinute)}
              {plannedMinutes > 0
                ? ` / ${formatSimClock(plannedMinutes)}`
                : ''}{' '}
              · {speedMultiplier}x (1 s = {speedMultiplier * 10} min)
            </span>

            {plannedMinutes > 0 && (
              <div
                role="progressbar"
                aria-label="Progresso da simulação"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 w-32 overflow-hidden rounded-full bg-bg-subtle"
              >
                <div
                  className="h-full rounded-full bg-brand-primary transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}

            {nextScheduled && nextScheduled.minute > currentMinute && (
              <span className="text-xs font-medium text-status-warning-fg">
                Próxima falha em {nextScheduled.minute - currentMinute} min (
                {formatSimClock(nextScheduled.minute)})
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isFinished && (
            <TemporalControls
              runId={runId}
              status={status}
              speedMultiplier={speedMultiplier}
              onControlSuccess={onControlSuccess}
            />
          )}
          {isFinished && (
            <Link to={`/runs/${encodeURIComponent(runId)}/relatorio`}>
              <Button variant="primary" size="sm">
                <span>Ver relatório individual</span>
                <ArrowRight className="h-4 w-4" aria-hidden={true} />
              </Button>
            </Link>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-status-critical-fg/30 bg-status-critical-bg px-3 py-1.5 text-xs font-medium text-status-critical-fg"
        >
          {error}
        </p>
      )}

      {isReconnecting && (
        <div className="flex items-center gap-2 rounded-lg border border-status-warning-fg/30 bg-status-warning-bg px-3 py-1.5 text-xs font-medium text-status-warning-fg">
          <WifiOff className="h-3.5 w-3.5" aria-hidden={true} />
          <span>
            Conexão SSE instável. Tentando reconectar ao stream da simulação...
          </span>
        </div>
      )}
    </Card>
  );
});
