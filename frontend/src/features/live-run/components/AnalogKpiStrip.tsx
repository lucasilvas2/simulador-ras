import { memo } from 'react';
import {
  classifyDissolvedOxygen,
  classifyFeedConversion,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import type { TelemetryPoint } from '../../../shared/api/types';
import { Card } from '../../../shared/ui/Card';
import { HelpTooltip } from '../../../shared/ui/HelpTooltip';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';

export interface AnalogKpiStripProps {
  latestPoint: TelemetryPoint | null;
  volumeM3?: number | null;
}

function classifySurvival(survivalPct: number): RasStatus {
  if (survivalPct >= 98) return 'STABLE';
  if (survivalPct >= 90) return 'WARNING';
  return 'CRITICAL';
}

function classifyAmmonia(nh3MgL: number): RasStatus {
  if (nh3MgL >= 0.05) return 'CRITICAL';
  if (nh3MgL >= 0.02) return 'WARNING';
  return 'STABLE';
}

function clampPct(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

function barColorClass(status: RasStatus | null): string {
  if (status === 'CRITICAL') return 'bg-status-critical-fg';
  if (status === 'WARNING') return 'bg-status-warning-fg';
  return 'bg-status-stable-fg';
}

function cardBorderClass(status: RasStatus | null): string {
  if (status === 'CRITICAL') return 'border-status-critical-fg/60';
  if (status === 'WARNING') return 'border-status-warning-fg/50';
  return '';
}

export const AnalogKpiStrip = memo(function AnalogKpiStrip({ latestPoint, volumeM3 }: AnalogKpiStripProps) {
  const odStatus = latestPoint ? classifyDissolvedOxygen(latestPoint.odMgL) : null;
  const survivalStatus = latestPoint
    ? classifySurvival(latestPoint.survivalPct)
    : null;
  const ammoniaStatus = latestPoint
    ? classifyAmmonia(latestPoint.nh3MgL)
    : null;
  const hasFcr = Boolean(latestPoint && latestPoint.fcr > 0);
  const caStatus =
    latestPoint && latestPoint.fcr > 0
      ? classifyFeedConversion(latestPoint.fcr)
      : null;

  const densityLabel =
    latestPoint && volumeM3 && volumeM3 > 0
      ? ` · ${(latestPoint.biomassKg / volumeM3).toFixed(1).replace('.', ',')} kg/m³`
      : '';

  const caHelpText =
    latestPoint && !hasFcr
      ? latestPoint.cumulativeFeedKg <= 0
        ? 'A Conversão Alimentar (CA) passa a ser calculada após o início dos tratos e um ganho mínimo de biomassa (+0,5% da biomassa inicial).'
        : 'CA indisponível porque ainda não há ganho líquido de biomassa (+0,5% da inicial) ou houve perda de biomassa por mortalidade.'
      : undefined;

  const items = [
    {
      label: 'Oxigênio Dissolvido (OD)',
      value: latestPoint
        ? `${latestPoint.odMgL.toFixed(2).replace('.', ',')} mg/L`
        : '—',
      hint: 'Ideal ≥ 5,0 · Crítico < 3,0',
      status: odStatus,
      pct: latestPoint ? clampPct(latestPoint.odMgL, 0, 10) : 0,
    },
    {
      label: 'Sobrevivência · Biomassa',
      value: latestPoint
        ? `${latestPoint.survivalPct.toFixed(1).replace('.', ',')}% · ${latestPoint.biomassKg.toFixed(0)} kg`
        : '—',
      hint: `Escala 80–100% · Ideal ≥ 98%${densityLabel}`,
      status: survivalStatus,
      pct: latestPoint ? clampPct(latestPoint.survivalPct, 80, 100) : 0,
    },
    {
      label: 'Amônia (NH₃ / TAN)',
      value: latestPoint
        ? `${latestPoint.nh3MgL.toFixed(3).replace('.', ',')} mg/L`
        : '—',
      hint: latestPoint
        ? `NH₃ < 0,02 ideal · TAN ${latestPoint.tanMgL.toFixed(2).replace('.', ',')} mg/L`
        : 'NH₃ < 0,02 ideal · Crítico ≥ 0,05',
      status: ammoniaStatus,
      pct: latestPoint ? clampPct(latestPoint.nh3MgL, 0, 0.08) : 0,
    },
    {
      label: 'Conversão Alimentar (CA)',
      value:
        latestPoint && hasFcr
          ? latestPoint.fcr.toFixed(2).replace('.', ',')
          : '—',
      hint: 'Ideal ≤ 1,3 · Crítico > 1,5',
      status: caStatus,
      pct: latestPoint && hasFcr ? clampPct(latestPoint.fcr, 0.8, 2.5) : 0,
      helpText: caHelpText,
      helpLabel: 'Explicação sobre Conversão Alimentar indisponível',
    },
  ];

  return (
    <section
      aria-label="Indicadores instantâneos"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {items.map((item) => (
        <Card
          key={item.label}
          className={cn('space-y-2 p-3.5', cardBorderClass(item.status))}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
              {item.label}
              {item.helpText && (
                <HelpTooltip text={item.helpText} label={item.helpLabel} />
              )}
            </span>
            {item.status && <StatusBadge status={item.status} />}
          </div>
          <div className="grid items-center font-mono text-xl font-bold text-text-primary">
            <span
              aria-hidden={Boolean(latestPoint)}
              className={cn(
                'ras-skeleton col-start-1 row-start-1 inline-block h-7 w-24 rounded transition-opacity duration-500 ease-out',
                latestPoint ? 'pointer-events-none opacity-0' : 'opacity-100'
              )}
            />
            <span
              className={cn(
                'col-start-1 row-start-1 transition-opacity duration-500 ease-out',
                latestPoint ? 'opacity-100' : 'opacity-0'
              )}
            >
              {latestPoint ? item.value : ''}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={item.label}
            aria-valuenow={Math.round(item.pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            className={cn(
              'h-1.5 w-full overflow-hidden rounded-full bg-bg-subtle',
              !latestPoint && 'ras-skeleton'
            )}
          >
            <div
              className={cn(
                'h-full rounded-full transition-all',
                barColorClass(item.status)
              )}
              style={{ width: `${item.pct}%` }}
            />
          </div>
          <p className="text-[11px] text-text-muted">{item.hint}</p>
        </Card>
      ))}
    </section>
  );
});
