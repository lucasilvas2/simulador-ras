import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Clock, Gauge, WifiOff } from 'lucide-react';
import {
  classifyDissolvedOxygen,
  classifyFeedConversion,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import type { RunStatus } from '../../../shared/api/types';
import { TelemetryCharts } from '../../../shared/charts/TelemetryCharts';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { InterventionPanel } from '../components/InterventionPanel';
import { TemporalControls } from '../components/TemporalControls';
import { useRunStream } from '../hooks/useRunStream';

const RUN_STATUS_META: Record<
  RunStatus,
  { rasStatus: RasStatus; label: string }
> = {
  PENDING: { rasStatus: 'WARNING', label: 'PENDING · Aguardando' },
  RUNNING: { rasStatus: 'STABLE', label: 'RUNNING · Em execução' },
  PAUSED: { rasStatus: 'WARNING', label: 'PAUSED · Pausada' },
  COMPLETED: { rasStatus: 'STABLE', label: 'COMPLETED · Concluída' },
  STOPPED: { rasStatus: 'WARNING', label: 'STOPPED · Interrompida' },
  FAILED: { rasStatus: 'CRITICAL', label: 'FAILED · Falhou' },
};

function formatSimulatedDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) {
    return `${mins} min`;
  }
  return `${hours}h ${mins.toString().padStart(2, '0')}m`;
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
  } = useRunStream(runId);

  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const currentMinute = latestPoint?.simulatedMinute ?? 0;
  const plannedMinutes = snapshot?.config.durationSimulatedMinutes ?? 0;
  const statusMeta = status ? RUN_STATUS_META[status] : null;

  const isFinished = status === 'COMPLETED' || status === 'STOPPED';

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

      <Card className="space-y-4">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-semibold text-text-primary">
                Acompanhamento Ao Vivo
              </h1>
              {statusMeta && (
                <StatusBadge
                  status={statusMeta.rasStatus}
                  label={statusMeta.label}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-brand-primary" aria-hidden={true} />
                <span>
                  Tempo simulado:{' '}
                  <strong className="font-mono text-text-primary">
                    {formatSimulatedDuration(currentMinute)}
                  </strong>
                  {plannedMinutes > 0 &&
                    ` / ${formatSimulatedDuration(plannedMinutes)}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Gauge className="h-3.5 w-3.5 text-brand-primary" aria-hidden={true} />
                <span>
                  Relação temporal:{' '}
                  <strong className="font-mono text-text-primary">
                    {speedMultiplier}x
                  </strong>{' '}
                  (1s real ≈ {speedMultiplier} min simulado
                  {speedMultiplier > 1 ? 's' : ''})
                </span>
              </span>
              {snapshot?.tank && (
                <span>
                  Tanque: <strong className="text-text-primary">{snapshot.tank.name}</strong> ({snapshot.tank.volumeM3} m³)
                </span>
              )}
            </div>
          </div>

          <TemporalControls
            runId={runId}
            status={status}
            speedMultiplier={speedMultiplier}
          />
        </div>
      </Card>

      <section aria-label="Indicadores instantâneos" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              Oxigênio Dissolvido
            </span>
            {latestPoint && (
              <StatusBadge
                status={classifyDissolvedOxygen(latestPoint.odMgL)}
              />
            )}
          </div>
          <p className="font-mono text-2xl font-semibold text-text-primary">
            {latestPoint ? `${latestPoint.odMgL.toFixed(2)} mg/L` : '—'}
          </p>
          <p className="text-xs text-text-secondary">
            {latestPoint
              ? `Saturação: ${latestPoint.odSatPct.toFixed(0)}%`
              : 'Aguardando telemetria'}
          </p>
        </Card>

        <Card className="space-y-2">
          <span className="text-xs font-medium text-text-muted">
            Temperatura &amp; pH
          </span>
          <p className="font-mono text-2xl font-semibold text-text-primary">
            {latestPoint ? `${latestPoint.tempC.toFixed(1)} °C` : '—'}
          </p>
          <p className="text-xs text-text-secondary">
            {latestPoint
              ? `pH ${latestPoint.ph.toFixed(2)} · NH₃ ${latestPoint.nh3MgL.toFixed(3)} mg/L`
              : 'Aguardando telemetria'}
          </p>
        </Card>

        <Card className="space-y-2">
          <span className="text-xs font-medium text-text-muted">
            Biomassa &amp; Sobrevivência
          </span>
          <p className="font-mono text-2xl font-semibold text-text-primary">
            {latestPoint ? `${latestPoint.biomassKg.toFixed(1)} kg` : '—'}
          </p>
          <p className="text-xs text-text-secondary">
            {latestPoint
              ? `Sobrevivência: ${latestPoint.survivalPct.toFixed(1)}% (${latestPoint.livingFishCount} peixes)`
              : 'Aguardando telemetria'}
          </p>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">
              Conversão Alimentar (CA)
            </span>
            {latestPoint && (
              <StatusBadge status={classifyFeedConversion(latestPoint.fcr)} />
            )}
          </div>
          <p className="font-mono text-2xl font-semibold text-text-primary">
            {latestPoint ? latestPoint.fcr.toFixed(2) : '—'}
          </p>
          <p className="text-xs text-text-secondary">
            {latestPoint
              ? `Ração acumulada: ${latestPoint.cumulativeFeedKg.toFixed(2)} kg`
              : 'Aguardando telemetria'}
          </p>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <TelemetryCharts points={points} syncId="ras-live" />

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-text-primary">
                Alertas Operacionais
              </h2>
              <span className="text-xs text-text-muted">
                {alerts.length} registro{alerts.length === 1 ? '' : 's'}
              </span>
            </div>

            {alerts.length === 0 ? (
              <p className="text-sm text-text-muted">
                Nenhum alerta emitido até o momento.
              </p>
            ) : (
              <ul className="space-y-2">
                {alerts.map((alert) => {
                  const badgeStatus: RasStatus =
                    alert.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING';
                  return (
                    <li
                      key={alert.eventId || alert.id}
                      className="flex flex-col justify-between gap-2 rounded-lg border border-border-default bg-bg-subtle p-3 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <StatusBadge
                            status={badgeStatus}
                            label={alert.severity}
                          />
                          <span className="font-mono text-xs text-text-muted">
                            min {alert.simulatedMinute}
                          </span>
                        </div>
                        <p className="text-sm text-text-primary">
                          {alert.message}
                        </p>
                      </div>
                      <span className="font-mono text-xs text-text-secondary">
                        {alert.metric}: {alert.value.toFixed(2)} (limite{' '}
                        {alert.threshold.toFixed(2)})
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <aside className="lg:col-span-1">
          <InterventionPanel
            runId={runId}
            runStatus={status}
            events={events}
          />
        </aside>
      </div>
    </PageShell>
  );
}
