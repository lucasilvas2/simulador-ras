import { Link, useParams } from 'react-router-dom';
import { ArrowRight, WifiOff } from 'lucide-react';
import {
  classifyDissolvedOxygen,
  classifyFeedConversion,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import type { RunEvent, RunStatus } from '../../../shared/api/types';
import {
  TelemetryCharts,
  type FaultWindow,
} from '../../../shared/charts/TelemetryCharts';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';
import { InterventionPanel } from '../components/InterventionPanel';
import { TemporalControls } from '../components/TemporalControls';
import { useRunStream } from '../hooks/useRunStream';

const RUN_STATUS_META: Record<
  RunStatus,
  { rasStatus: RasStatus; label: string; verb: string }
> = {
  PENDING: { rasStatus: 'WARNING', label: 'Aguardando', verb: 'Aguardando' },
  RUNNING: { rasStatus: 'STABLE', label: 'Em execução', verb: 'Simulando' },
  PAUSED: { rasStatus: 'WARNING', label: 'Pausada', verb: 'Pausado' },
  COMPLETED: { rasStatus: 'STABLE', label: 'Concluída', verb: 'Concluído' },
  STOPPED: { rasStatus: 'WARNING', label: 'Interrompida', verb: 'Interrompido' },
  FAILED: { rasStatus: 'CRITICAL', label: 'Falhou', verb: 'Falhou' },
};

function formatClockDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}h${mins.toString().padStart(2, '0')}`;
}

function classifySurvival(survivalPct: number): RasStatus {
  if (survivalPct >= 98) {
    return 'STABLE';
  }
  if (survivalPct >= 90) {
    return 'WARNING';
  }
  return 'CRITICAL';
}

function classifyAmmonia(nh3MgL: number): RasStatus {
  if (nh3MgL >= 0.05) {
    return 'CRITICAL';
  }
  if (nh3MgL >= 0.02) {
    return 'WARNING';
  }
  return 'STABLE';
}

function semioticCardBorder(status: RasStatus | null): string {
  if (status === 'CRITICAL') {
    return 'border-status-critical-fg/60';
  }
  if (status === 'WARNING') {
    return 'border-status-warning-fg/50';
  }
  return '';
}

function deriveFaultWindows(
  events: RunEvent[],
  currentMinute: number
): FaultWindow[] {
  const windows: FaultWindow[] = [];
  let openAerationStart: number | null = null;
  let openAerationDuration: number | null = null;

  for (const ev of events) {
    if (ev.kind === 'AERATION_OFF' && ev.status === 'APPLIED') {
      openAerationStart = ev.simulatedMinute;
      openAerationDuration =
        typeof ev.details.durationMinutes === 'number'
          ? ev.details.durationMinutes
          : null;
    } else if (
      (ev.action === 'RESTORE_AERATION' || ev.kind === 'RESTORE_AERATION') &&
      ev.status === 'APPLIED' &&
      openAerationStart !== null
    ) {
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

export function LiveRunPage() {
  const { runId = '' } = useParams<{ runId: string }>();
  const {
    snapshot,
    points,
    events,
    alerts,
    status,
    speedMultiplier,
    isReconnecting,
    error,
    applyControlUpdate,
  } = useRunStream(runId);

  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const currentMinute = latestPoint?.simulatedMinute ?? 0;
  const plannedMinutes = snapshot?.config.durationSimulatedMinutes ?? 0;
  const statusMeta = status ? RUN_STATUS_META[status] : null;

  const isFinished = status === 'COMPLETED' || status === 'STOPPED';

  const odStatus = latestPoint ? classifyDissolvedOxygen(latestPoint.odMgL) : null;
  const survivalStatus = latestPoint
    ? classifySurvival(latestPoint.survivalPct)
    : null;
  const ammoniaStatus = latestPoint
    ? classifyAmmonia(latestPoint.nh3MgL)
    : null;
  const caStatus = latestPoint
    ? classifyFeedConversion(latestPoint.fcr)
    : null;

  const topBarStatus: RasStatus | null =
    odStatus === 'CRITICAL'
      ? 'CRITICAL'
      : statusMeta
        ? statusMeta.rasStatus
        : null;
  const topBarLabel =
    odStatus === 'CRITICAL'
      ? 'Crítico'
      : statusMeta
        ? statusMeta.label
        : undefined;

  const faultWindows = deriveFaultWindows(events, currentMinute);
  const recentAlerts = [...alerts].reverse().slice(0, 5);

  return (
    <PageShell className="space-y-6">
      {error && (
        <Card className="border-status-critical-fg/30 bg-status-critical-bg">
          <p className="text-sm font-medium text-status-critical-fg">
            {error}
          </p>
        </Card>
      )}

      {isReconnecting && (
        <Card className="flex items-center gap-2 border-status-warning-fg/30 bg-status-warning-bg py-3">
          <WifiOff
            className="h-4 w-4 text-status-warning-fg"
            aria-hidden={true}
          />
          <p className="text-xs font-medium text-status-warning-fg">
            Conexão SSE instável. Tentando reconectar ao stream da simulação...
          </p>
        </Card>
      )}

      {isFinished && (
        <Card className="flex flex-col items-start justify-between gap-4 border-brand-primary/30 bg-brand-subtle sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-text-primary">
              Simulação encerrada
            </h2>
            <p className="text-xs text-text-secondary">
              Os indicadores consolidados e a linha do tempo completa já estão
              disponíveis no relatório individual.
            </p>
          </div>
          <Link to={`/runs/${encodeURIComponent(runId)}/relatorio`}>
            <Button variant="primary" size="sm">
              <span>Ver relatório individual</span>
              <ArrowRight className="h-4 w-4" aria-hidden={true} />
            </Button>
          </Link>
        </Card>
      )}

      <Card>
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-semibold text-text-primary">
                {snapshot?.tank
                  ? `${snapshot.tank.name} (${snapshot.tank.volumeM3} m³)`
                  : 'Painel Ao Vivo'}
              </h1>
              {topBarStatus && (
                <StatusBadge status={topBarStatus} label={topBarLabel} />
              )}
            </div>
            <p className="font-mono text-xs text-text-secondary">
              {statusMeta?.verb ?? 'Simulando'} ·{' '}
              {formatClockDuration(currentMinute)}
              {plannedMinutes > 0
                ? ` / ${formatClockDuration(plannedMinutes)} simuladas`
                : ' simuladas'}{' '}
              · {speedMultiplier}x (1 s = {speedMultiplier} min)
            </p>
          </div>

          <TemporalControls
            runId={runId}
            status={status}
            speedMultiplier={speedMultiplier}
            onControlSuccess={applyControlUpdate}
          />
        </div>
      </Card>

      <section
        aria-label="Indicadores instantâneos"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card className={cn('space-y-2', semioticCardBorder(odStatus))}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              Oxigênio Dissolvido (OD)
            </span>
            {odStatus && <StatusBadge status={odStatus} />}
          </div>
          <p className="font-mono text-2xl font-bold text-text-primary">
            {latestPoint
              ? `${latestPoint.odMgL.toFixed(2).replace('.', ',')} mg/L`
              : '—'}
          </p>
        </Card>

        <Card className={cn('space-y-2', semioticCardBorder(survivalStatus))}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              Sobrevivência · Biomassa
            </span>
            {survivalStatus && <StatusBadge status={survivalStatus} />}
          </div>
          <p className="font-mono text-2xl font-bold text-text-primary">
            {latestPoint
              ? `${latestPoint.survivalPct.toFixed(1).replace('.', ',')}% · ${latestPoint.biomassKg.toFixed(0)} kg`
              : '—'}
          </p>
        </Card>

        <Card className={cn('space-y-2', semioticCardBorder(ammoniaStatus))}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              Amônia Total
            </span>
            {ammoniaStatus && <StatusBadge status={ammoniaStatus} />}
          </div>
          <p className="font-mono text-2xl font-bold text-text-primary">
            {latestPoint
              ? `${latestPoint.tanMgL.toFixed(2).replace('.', ',')} mg/L`
              : '—'}
          </p>
        </Card>

        <Card className={cn('space-y-2', semioticCardBorder(caStatus))}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              Conversão Alimentar (CA)
            </span>
            {caStatus && <StatusBadge status={caStatus} />}
          </div>
          <p className="font-mono text-2xl font-bold text-text-primary">
            {latestPoint ? latestPoint.fcr.toFixed(2).replace('.', ',') : '—'}
          </p>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="min-w-0">
          <TelemetryCharts
            points={points}
            syncId="ras-live"
            faultWindows={faultWindows}
          />
        </div>

        <aside className="space-y-6">
          <InterventionPanel
            runId={runId}
            runStatus={status}
            events={events}
          />

          <Card className="space-y-3">
            <h2 className="text-base font-semibold text-text-primary">
              Alertas recentes
            </h2>

            {recentAlerts.length === 0 ? (
              <p className="text-sm text-text-muted">
                Nenhum alerta emitido até o momento.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {recentAlerts.map((alert) => {
                  const badgeStatus: RasStatus =
                    alert.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING';
                  return (
                    <li
                      key={alert.eventId || alert.id}
                      className={cn(
                        'space-y-2 rounded-lg border bg-bg-surface p-3',
                        semioticCardBorder(badgeStatus)
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge status={badgeStatus} />
                        <span className="font-mono text-xs text-text-muted">
                          {formatClockDuration(alert.simulatedMinute)} simulado
                        </span>
                      </div>
                      <p className="text-xs text-text-primary">
                        {alert.message}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
