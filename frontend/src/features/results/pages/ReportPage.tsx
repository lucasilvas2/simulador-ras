import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, GitCompare, Zap } from 'lucide-react';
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
import {
  formatPresetLabel,
  formatRunDisplayName,
  formatRunDuration,
} from '../../../shared/domain/runLabels';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';

interface TimelineEntry {
  id: string;
  simulatedMinute: number;
  kind: 'EVENT' | 'ALERT';
  title: string;
  description: string;
  severity?: RasStatus;
}

const BANNER_CLASSES: Record<RasStatus, string> = {
  CRITICAL: 'bg-status-critical-bg border-status-critical-fg/40',
  WARNING: 'bg-status-warning-bg border-status-warning-fg/40',
  STABLE: 'bg-status-stable-bg border-status-stable-fg/40',
};

const BANNER_TITLE_CLASSES: Record<RasStatus, string> = {
  CRITICAL: 'text-status-critical-fg',
  WARNING: 'text-status-warning-fg',
  STABLE: 'text-status-stable-fg',
};

const KPI_BORDER_CLASSES: Record<RasStatus, string> = {
  CRITICAL: 'border-status-critical-fg/50',
  WARNING: 'border-status-warning-fg/50',
  STABLE: 'border-status-stable-fg/40',
};

function formatSimulatedTime(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hrs).padStart(2, '0')}h${String(mins).padStart(2, '0')}`;
}

function classifySurvival(survivalPct: number): RasStatus {
  if (survivalPct >= 98) {
    return 'STABLE';
  }
  if (survivalPct >= 95) {
    return 'WARNING';
  }
  return 'CRITICAL';
}

function computeBiologicalVerdict(metrics: SummaryMetrics | null): {
  status: RasStatus;
  summary: string;
} {
  if (!metrics) {
    return {
      status: 'WARNING',
      summary: 'A execução ainda não possui métricas finais consolidadas.',
    };
  }

  const odStatus = classifyDissolvedOxygen(metrics.minOdMgL);
  const fcrStatus = classifyFeedConversion(metrics.finalFcr);
  const mortalityPct = Math.max(0, 100 - metrics.finalSurvivalPct);

  if (
    odStatus === 'CRITICAL' ||
    fcrStatus === 'CRITICAL' ||
    metrics.criticalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 95
  ) {
    return {
      status: 'CRITICAL',
      summary: `O oxigênio mínimo atingiu ${metrics.minOdMgL.toFixed(2)} mg/L (limiar crítico < 3,0 mg/L), gerando mortalidade de ${mortalityPct.toFixed(1)}% do lote e conversão alimentar de ${metrics.finalFcr.toFixed(2)} CA.`,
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
      summary: `Foram registrados desvios moderados de qualidade de água (OD mínimo de ${metrics.minOdMgL.toFixed(2)} mg/L) com sobrevivência final de ${metrics.finalSurvivalPct.toFixed(1)}% e conversão alimentar de ${metrics.finalFcr.toFixed(2)} CA.`,
    };
  }

  return {
    status: 'STABLE',
    summary: `Parâmetros de qualidade de água (OD mínimo ${metrics.minOdMgL.toFixed(2)} mg/L), sobrevivência (${metrics.finalSurvivalPct.toFixed(1)}%) e conversão alimentar (${metrics.finalFcr.toFixed(2)} CA) mantidos na faixa ideal.`,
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

function buildRecommendations(
  metrics: SummaryMetrics | null,
  events: RunEvent[]
): string[] {
  if (!metrics) {
    return [
      'Aguardar a consolidação final dos indicadores para emitir condutas operacionais.',
    ];
  }

  const recommendations: string[] = [];
  const hasAerationIssue =
    metrics.minOdMgL < 5.0 ||
    events.some((ev) => ev.kind.toUpperCase().includes('AERATION'));

  if (metrics.minOdMgL < 3.0) {
    recommendations.push(
      'Acionar oxigenação auxiliar (O₂ puro ou aeradores de backup) em menos de 20 minutos.'
    );
  } else if (hasAerationIssue) {
    recommendations.push(
      'Monitorar saturação de OD e manter redundância de aeração ativa.'
    );
  }

  if (metrics.minOdMgL < 4.0 || metrics.finalFcr > 1.45) {
    recommendations.push(
      'Suspender ou reduzir alimentação durante janelas de queda de aeração ou estresse térmico.'
    );
  }

  if (metrics.maxNh3MgL > 0.02 || metrics.maxCo2MgL > 15) {
    recommendations.push(
      'Verificar vazão de recirculação, retrolavagem do filtro mecânico e eficiência da desgaseificação.'
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      'Manter a rotina atual de arraçoamento, recirculação e monitoramento preventivo.'
    );
  }

  return recommendations;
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
  const recommendations = buildRecommendations(metrics, snapshot.events);

  const baseRun = completedRunsQuery.data?.find(
    (r) =>
      r.id !== runId &&
      (r.presetId?.toLowerCase().includes('base') ?? false)
  );

  const compareBaseHref = baseRun
    ? `/comparar?runA=${encodeURIComponent(baseRun.id)}&runB=${encodeURIComponent(runId)}`
    : `/comparar?runB=${encodeURIComponent(runId)}`;

  const compareOtherHref = `/comparar?runA=${encodeURIComponent(runId)}`;

  const totalMinutes =
    snapshot.run.totalSimulatedMinutes ?? snapshot.config.durationSimulatedMinutes;
  const initialBiomassKg =
    (snapshot.config.batch.fishCount * snapshot.config.batch.initialAvgWeightGrams) / 1000;
  const biomassForDensity = metrics?.finalBiomassKg ?? initialBiomassKg;
  const densityKgM3 =
    snapshot.tank.volumeM3 > 0 ? biomassForDensity / snapshot.tank.volumeM3 : 0;

  const odStatus = metrics ? classifyDissolvedOxygen(metrics.minOdMgL) : 'WARNING';
  const survivalStatus = metrics
    ? classifySurvival(metrics.finalSurvivalPct)
    : 'WARNING';
  const fcrStatus = metrics ? classifyFeedConversion(metrics.finalFcr) : 'WARNING';

  return (
    <PageShell className="space-y-5">
      {/* TopBar em Card branco */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/historico"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-default bg-bg-subtle px-3 text-xs font-medium text-text-primary transition-colors hover:bg-bg-canvas"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden={true} />
            Histórico
          </Link>

          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg font-bold text-text-primary">
                Relatório da Simulação
              </h1>
              <StatusBadge status={verdict.status} />
            </div>
            <p className="text-xs text-text-secondary">
              {formatRunDisplayName(snapshot.run)}
              {snapshot.run.name?.trim()
                ? ` · ${formatPresetLabel(snapshot.run.presetId)}`
                : ''}{' '}
              · {snapshot.tank.name} · Duração configurada:{' '}
              {formatRunDuration(totalMinutes)} · Densidade:{' '}
              {densityKgM3.toFixed(0)} kg/m³
            </p>
          </div>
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
              Comparar com outra simulação
            </Button>
          </Link>
        </div>
      </Card>

      {/* Banner Resumo do comportamento do tanque */}
      <Card
        className={cn('space-y-1.5 border', BANNER_CLASSES[verdict.status])}
        role="region"
        aria-label="Resumo do comportamento do tanque"
      >
        <h2 className={cn('text-sm font-bold', BANNER_TITLE_CLASSES[verdict.status])}>
          Resumo do comportamento do tanque
        </h2>
        <p className="text-sm text-text-primary">{verdict.summary}</p>
      </Card>

      {/* 4 KPI Cards */}
      {metrics && (
        <section
          aria-label="Indicadores consolidados"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Card className={cn('space-y-3 border', KPI_BORDER_CLASSES[odStatus])}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">
                Oxigênio mínimo (OD)
              </span>
              <StatusBadge status={odStatus} />
            </div>
            <p className="font-mono text-2xl font-bold text-text-primary">
              {metrics.minOdMgL.toFixed(2)} mg/L
            </p>
          </Card>

          <Card className={cn('space-y-3 border', KPI_BORDER_CLASSES[survivalStatus])}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">
                Sobrevivência final
              </span>
              <StatusBadge status={survivalStatus} />
            </div>
            <p className="font-mono text-2xl font-bold text-text-primary">
              {metrics.finalSurvivalPct.toFixed(1)}%
            </p>
          </Card>

          <Card className={cn('space-y-3 border', KPI_BORDER_CLASSES[survivalStatus])}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">
                Biomassa final
              </span>
              <StatusBadge status={survivalStatus} />
            </div>
            <p className="font-mono text-2xl font-bold text-text-primary">
              {metrics.finalBiomassKg.toFixed(1)} kg
            </p>
          </Card>

          <Card className={cn('space-y-3 border', KPI_BORDER_CLASSES[fcrStatus])}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-secondary">
                Conversão Alimentar
              </span>
              <StatusBadge status={fcrStatus} />
            </div>
            <p className="font-mono text-2xl font-bold text-text-primary">
              {metrics.finalFcr.toFixed(2)} CA
            </p>
          </Card>
        </section>
      )}

      {/* Corpo em 2 colunas: Gráficos à esquerda + Linha do tempo e Condutas à direita */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr] lg:items-start">
        <section aria-label="Curvas temporais consolidadas">
          <TelemetryCharts points={snapshot.telemetryPoints} syncId="ras-report" />
        </section>

        <aside className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-sm font-bold text-text-primary">
              Linha do tempo (Causa &amp; Efeito)
            </h2>

            {timeline.length === 0 ? (
              <p className="text-xs text-text-muted">
                Nenhum evento ou alerta foi registrado durante esta simulação.
              </p>
            ) : (
              <ol className="space-y-2.5">
                {timeline.map((entry) => {
                  const isAlert = entry.kind === 'ALERT' && entry.severity;
                  const borderClass = isAlert
                    ? KPI_BORDER_CLASSES[entry.severity!]
                    : 'border-border-default';

                  return (
                    <li
                      key={entry.id}
                      className={cn(
                        'rounded-lg border bg-bg-surface p-3 space-y-1.5',
                        borderClass
                      )}
                    >
                      {isAlert && entry.severity ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <StatusBadge status={entry.severity} />
                            <span className="font-mono text-xs text-text-muted">
                              {formatSimulatedTime(entry.simulatedMinute)} simulado
                            </span>
                          </div>
                          <p className="text-xs text-text-secondary">
                            {entry.description}
                          </p>
                        </>
                      ) : (
                        <div className="flex items-start gap-2">
                          <Zap
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warning-fg"
                            aria-hidden={true}
                          />
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-text-primary">
                              {entry.title}
                            </p>
                            <p className="text-xs text-text-secondary">
                              Início: {formatSimulatedTime(entry.simulatedMinute)} ·{' '}
                              {entry.description}
                            </p>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          <Card variant="subtle" className="space-y-2">
            <h2 className="text-sm font-bold text-text-primary">
              Condutas recomendadas
            </h2>
            <ul className="list-disc space-y-1.5 pl-4 text-xs text-text-secondary">
              {recommendations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </PageShell>
  );
}
