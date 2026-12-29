import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, GitCompare, Clock, AlertTriangle, Activity } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import type {
  RunAlert,
  RunEvent,
  RunSnapshotResponse,
  SummaryMetrics,
} from '../../../shared/api/types';
import { TelemetryCharts } from '../../../shared/charts/TelemetryCharts';
import {
  classifyDissolvedOxygen,
  classifyFeedConversion,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';

interface TimelineEntry {
  id: string;
  simulatedMinute: number;
  kind: 'EVENT' | 'ALERT';
  title: string;
  description: string;
  severity?: RasStatus;
}

function computeBiologicalVerdict(metrics: SummaryMetrics | null): {
  status: RasStatus;
  label: string;
  summary: string;
} {
  if (!metrics) {
    return {
      status: 'WARNING',
      label: 'Sem métricas consolidadas',
      summary: 'A execução ainda não possui métricas finais consolidadas.',
    };
  }

  const odStatus = classifyDissolvedOxygen(metrics.minOdMgL);
  const fcrStatus = classifyFeedConversion(metrics.finalFcr);

  if (
    odStatus === 'CRITICAL' ||
    fcrStatus === 'CRITICAL' ||
    metrics.criticalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 95
  ) {
    return {
      status: 'CRITICAL',
      label: 'Risco Biológico Crítico',
      summary:
        'O lote sofreu estresse severo ou perda relevante de sobrevivência durante o ciclo simulado.',
    };
  }

  if (
    odStatus === 'WARNING' ||
    fcrStatus === 'WARNING' ||
    metrics.totalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 98
  ) {
    return {
      status: 'WARNING',
      label: 'Operação com Alertas',
      summary:
        'Foram registrados desvios moderados de qualidade de água ou eficiência alimentar.',
    };
  }

  return {
    status: 'STABLE',
    label: 'Operação Estável',
    summary:
      'Parâmetros de qualidade de água, sobrevivência e conversão alimentar mantidos na faixa ideal.',
  };
}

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

function buildTimeline(events: RunEvent[], alerts: RunAlert[]): TimelineEntry[] {
  const eventEntries: TimelineEntry[] = events.map((ev) => ({
    id: `ev-${ev.id}`,
    simulatedMinute: ev.simulatedMinute,
    kind: 'EVENT',
    title: `${ev.kind} · ${ev.action}`,
    description: ev.reason ?? `Status: ${ev.status}`,
  }));

  const alertEntries: TimelineEntry[] = alerts.map((al) => ({
    id: `al-${al.id}`,
    simulatedMinute: al.simulatedMinute,
    kind: 'ALERT',
    title: al.alertType,
    description: `${al.message} (${al.metric}: ${al.value.toFixed(2)} / limite ${al.threshold.toFixed(2)})`,
    severity: alertSeverityToRasStatus(al.severity),
  }));

  return [...eventEntries, ...alertEntries].sort(
    (a, b) => a.simulatedMinute - b.simulatedMinute
  );
}

export function ReportPage() {
  const { runId = '' } = useParams<{ runId: string }>();

  const snapshotQuery = useQuery<RunSnapshotResponse>({
    queryKey: ['run-snapshot', runId],
    queryFn: () => runsApi.getSnapshot(runId),
    enabled: Boolean(runId),
  });

  const completedRunsQuery = useQuery({
    queryKey: ['runs', 'COMPLETED'],
    queryFn: () => runsApi.listRuns({ status: 'COMPLETED', limit: 20 }),
  });

  if (snapshotQuery.isLoading) {
    return (
      <PageShell>
        <Card>
          <p className="text-sm text-text-secondary">
            Carregando relatório consolidado da simulação...
          </p>
        </Card>
      </PageShell>
    );
  }

  if (snapshotQuery.isError || !snapshotQuery.data) {
    return (
      <PageShell>
        <Card className="space-y-3">
          <h1 className="text-lg font-semibold text-text-primary">
            Não foi possível carregar o relatório
          </h1>
          <p className="text-sm text-text-secondary">
            Verifique se a simulação existe e tente novamente.
          </p>
          <Link to="/" className="inline-block">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-4 w-4" aria-hidden={true} />
              Voltar ao início
            </Button>
          </Link>
        </Card>
      </PageShell>
    );
  }

  const snapshot = snapshotQuery.data;
  const metrics = snapshot.summaryMetrics ?? snapshot.run.summaryMetrics;
  const verdict = computeBiologicalVerdict(metrics);
  const timeline = buildTimeline(snapshot.events, snapshot.alerts);

  const baseRun = completedRunsQuery.data?.find(
    (r) =>
      r.id !== runId &&
      (r.presetId?.toLowerCase().includes('base') ?? false)
  );

  const compareBaseHref = baseRun
    ? `/comparar?runA=${encodeURIComponent(baseRun.id)}&runB=${encodeURIComponent(runId)}`
    : `/comparar?runB=${encodeURIComponent(runId)}`;

  const compareOtherHref = `/comparar?runA=${encodeURIComponent(runId)}`;

  const mortalityPct = metrics
    ? Math.max(0, 100 - metrics.finalSurvivalPct)
    : null;

  return (
    <PageShell className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            to={`/runs/${encodeURIComponent(runId)}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden={true} />
            Voltar para execução
          </Link>
          <h1 className="text-2xl font-bold text-text-primary">
            Relatório Biológico e Operacional
          </h1>
          <p className="text-sm text-text-secondary">
            Tanque: <span className="font-medium text-text-primary">{snapshot.tank.name}</span> ·
            Execução <span className="font-mono text-xs">{snapshot.run.id}</span> ·
            Duração:{' '}
            <span className="font-mono">
              {snapshot.run.totalSimulatedMinutes ?? snapshot.config.durationSimulatedMinutes} min
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to={compareBaseHref}>
            <Button variant="secondary" size="sm">
              <GitCompare className="h-4 w-4" aria-hidden={true} />
              Comparar com Cenário Base
            </Button>
          </Link>
          <Link to={compareOtherHref}>
            <Button variant="primary" size="sm">
              <GitCompare className="h-4 w-4" aria-hidden={true} />
              Comparar com outra simulação
            </Button>
          </Link>
        </div>
      </div>

      {/* Veredito Biológico */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-brand-primary" aria-hidden={true} />
            <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted">
              Veredito Biológico
            </h2>
          </div>
          <p className="text-sm text-text-secondary">{verdict.summary}</p>
        </div>
        <StatusBadge status={verdict.status} label={verdict.label} />
      </Card>

      {/* KPIs Consolidados */}
      {metrics && (
        <section aria-label="Indicadores consolidados" className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          <Card className="space-y-1">
            <span className="text-xs text-text-muted">Biomassa Final</span>
            <p className="font-mono text-xl font-semibold text-text-primary">
              {metrics.finalBiomassKg.toFixed(1)} kg
            </p>
          </Card>
          <Card className="space-y-1">
            <span className="text-xs text-text-muted">Mortalidade Acumulada</span>
            <p className="font-mono text-xl font-semibold text-text-primary">
              {mortalityPct !== null ? `${mortalityPct.toFixed(1)}%` : '—'}
            </p>
          </Card>
          <Card className="space-y-1">
            <span className="text-xs text-text-muted">Conversão Alimentar (CA)</span>
            <p className="font-mono text-xl font-semibold text-text-primary">
              {metrics.finalFcr.toFixed(2)}
            </p>
          </Card>
          <Card className="space-y-1">
            <span className="text-xs text-text-muted">OD Mínimo</span>
            <p className="font-mono text-xl font-semibold text-text-primary">
              {metrics.minOdMgL.toFixed(2)} mg/L
            </p>
          </Card>
          <Card className="space-y-1">
            <span className="text-xs text-text-muted">NH₃ Máxima</span>
            <p className="font-mono text-xl font-semibold text-text-primary">
              {metrics.maxNh3MgL.toFixed(3)} mg/L
            </p>
          </Card>
          <Card className="space-y-1">
            <span className="text-xs text-text-muted">Alertas (Críticos)</span>
            <p className="font-mono text-xl font-semibold text-text-primary">
              {metrics.totalAlertsCount} ({metrics.criticalAlertsCount})
            </p>
          </Card>
        </section>
      )}

      {/* Curvas Temporais */}
      <section aria-label="Curvas temporais consolidadas" className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">
          Curvas Temporais do Ciclo
        </h2>
        <TelemetryCharts points={snapshot.telemetryPoints} syncId="ras-report" />
      </section>

      {/* Linha do Tempo Causa-Efeito */}
      <section aria-label="Linha do tempo causa-efeito">
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand-primary" aria-hidden={true} />
            <h2 className="text-base font-semibold text-text-primary">
              Linha do Tempo Causa-Efeito
            </h2>
          </div>

          {timeline.length === 0 ? (
            <p className="text-sm text-text-muted">
              Nenhum evento ou alerta foi registrado durante esta simulação.
            </p>
          ) : (
            <ol className="space-y-3 border-l-2 border-border-default pl-4">
              {timeline.map((entry) => (
                <li key={entry.id} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-primary">
                      {entry.simulatedMinute} min
                    </span>
                    {entry.kind === 'ALERT' && entry.severity ? (
                      <StatusBadge status={entry.severity} label={entry.title} />
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-bg-subtle px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                        <AlertTriangle className="h-3 w-3" aria-hidden={true} />
                        {entry.title}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-text-secondary">{entry.description}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </section>
    </PageShell>
  );
}
