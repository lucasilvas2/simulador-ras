import { Fish, Flame, Utensils, Wind, Zap } from 'lucide-react';
import type { RunEvent, TankResponse, TelemetryPoint } from '../../../shared/api/types';
import { Card } from '../../../shared/ui/Card';
import { cn } from '../../../shared/ui/cn';
import { formatSimClock } from '../utils/deriveActionTimeline';

export interface TankSchematicCardProps {
  latestPoint: TelemetryPoint | null;
  tank: TankResponse | null;
  events: RunEvent[];
  currentMinute: number;
  feedMealsPerDay?: number | null;
  className?: string;
}

const RECENT_WINDOW_MIN = 5;

export function TankSchematicCard({
  latestPoint,
  tank,
  events,
  currentMinute,
  feedMealsPerDay,
  className,
}: TankSchematicCardProps) {
  let aerationOffEvent: RunEvent | null = null;
  let latestTempEvent: RunEvent | null = null;
  let latestOverfeedEvent: RunEvent | null = null;

  for (const ev of events) {
    if (ev.status !== 'APPLIED') continue;
    const isFaultStart = ev.kind === 'FAULT_STARTED';
    const isFaultEnd = ev.kind === 'FAULT_ENDED';

    if (
      ev.kind === 'AERATION_OFF' ||
      (isFaultStart && ev.action === 'AERATION_OFF')
    ) {
      aerationOffEvent = ev;
    } else if (
      ev.action === 'RESTORE_AERATION' ||
      ev.kind === 'RESTORE_AERATION' ||
      (isFaultEnd && ev.action === 'AERATION_OFF')
    ) {
      aerationOffEvent = null;
    } else if (
      ev.kind === 'TEMP_CHANGE' ||
      (isFaultStart && ev.action === 'TEMP_CHANGE')
    ) {
      latestTempEvent = ev;
    } else if (
      ev.kind === 'OVERFEEDING' ||
      (isFaultStart && ev.action === 'OVERFEEDING')
    ) {
      latestOverfeedEvent = ev;
    }
  }

  const isRecentlyApplied = (ev: RunEvent | null): boolean =>
    Boolean(ev && currentMinute - ev.simulatedMinute <= RECENT_WINDOW_MIN);

  const density =
    latestPoint && tank && tank.volumeM3 > 0
      ? `${(latestPoint.biomassKg / tank.volumeM3).toFixed(1).replace('.', ',')} kg/m³`
      : '—';

  const tempRecent = isRecentlyApplied(latestTempEvent);
  const aerationRecent = isRecentlyApplied(aerationOffEvent);
  const overfeedRecent = isRecentlyApplied(latestOverfeedEvent);

  return (
    <Card className={cn('flex flex-col space-y-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">
          Estado Físico do Tanque
        </h2>
        <span className="font-mono text-xs text-brand-primary">
          Ao vivo · {formatSimClock(currentMinute)}
        </span>
      </div>

      <div className="min-h-[168px] flex flex-1 flex-col justify-between rounded-xl border-2 border-sky-300 bg-sky-50/90 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium',
              aerationOffEvent
                ? 'border-status-critical-fg/60 bg-status-critical-bg text-status-critical-fg'
                : 'border-status-stable-fg/50 bg-status-stable-bg text-status-stable-fg'
            )}
          >
            <Wind className="h-3.5 w-3.5" aria-hidden={true} />
            <span>
              {aerationOffEvent
                ? `Aerador: DESLIGADO (${formatSimClock(aerationOffEvent.simulatedMinute)})`
                : 'Aerador: LIGADO'}
            </span>
            {aerationRecent && (
              <span className="inline-flex items-center gap-0.5 font-semibold">
                <Zap className="h-3 w-3" aria-hidden={true} />
                Aplicada agora
              </span>
            )}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-md border border-border-default bg-bg-surface px-2.5 py-1 text-xs font-medium text-text-primary">
            <Fish className="h-3.5 w-3.5 text-brand-primary" aria-hidden={true} />
            {latestPoint ? (
              <span className="ras-fade-in">
                {latestPoint.livingFishCount.toLocaleString('pt-BR')} px
              </span>
            ) : (
              <span className="ras-skeleton inline-block h-3.5 w-12 rounded" />
            )}
          </span>
        </div>

        <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 px-1 text-center font-mono text-[11px] text-text-primary">
          {latestPoint ? (
            <span className="ras-fade-in flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
              <span className="whitespace-nowrap">{density}</span>
              <span aria-hidden={true}>·</span>
              <span className="whitespace-nowrap">
                {feedMealsPerDay && feedMealsPerDay > 0
                  ? `Trato ${feedMealsPerDay}×/dia`
                  : 'Trato contínuo'}
              </span>
              <span aria-hidden={true}>·</span>
              <span className="whitespace-nowrap">
                {tank
                  ? `${tank.recirculationFlowM3h.toFixed(1).replace('.', ',')} m³/h`
                  : '—'}
              </span>
            </span>
          ) : (
            <span className="ras-skeleton inline-block h-3.5 w-48 rounded opacity-70" />
          )}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium',
              latestTempEvent
                ? 'border-status-warning-fg/60 bg-status-warning-bg text-status-warning-fg'
                : 'border-border-default bg-bg-surface text-text-primary'
            )}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden={true} />
            {latestPoint ? (
              <span className="ras-fade-in">
                {latestPoint.tempC.toFixed(1).replace('.', ',')} °C
              </span>
            ) : (
              <span className="ras-skeleton inline-block h-3.5 w-10 rounded" />
            )}
            {tempRecent && latestTempEvent && (
              <span className="inline-flex items-center gap-0.5 font-semibold">
                <Zap className="h-3 w-3" aria-hidden={true} />
                Aplicada agora ({formatSimClock(latestTempEvent.simulatedMinute)})
              </span>
            )}
          </span>

          {latestOverfeedEvent && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium',
                overfeedRecent
                  ? 'border-status-warning-fg/60 bg-status-warning-bg text-status-warning-fg'
                  : 'border-border-default bg-bg-surface text-text-secondary'
              )}
            >
              <Utensils className="h-3 w-3" aria-hidden={true} />
              <span>
                {overfeedRecent
                  ? `Aplicada agora (${formatSimClock(latestOverfeedEvent.simulatedMinute)})`
                  : `Ração extra (${formatSimClock(latestOverfeedEvent.simulatedMinute)})`}
              </span>
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
