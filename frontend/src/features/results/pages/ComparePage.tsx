import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { runsApi } from '../../../shared/api/runsApi';
import type {
  RunCompareResponse,
  RunSnapshotResponse,
  RunSummaryResponse,
  SummaryMetrics,
  TelemetryPoint,
} from '../../../shared/api/types';
import {
  classifyDissolvedOxygen,
  classifyFeedConversion,
  type RasStatus,
} from '../../../shared/domain/rasThresholds';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { SelectField } from '../../../shared/ui/SelectField';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';

function formatSigned(value: number, decimals: number, suffix = ''): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}${suffix}`;
}

function formatRunOptionLabel(run: RunSummaryResponse): string {
  const presetLabel = run.presetId ? ` · ${run.presetId}` : '';
  const durationLabel =
    run.totalSimulatedMinutes !== null ? ` · ${run.totalSimulatedMinutes} min` : '';
  return `${run.id}${presetLabel}${durationLabel}`;
}

function formatDurationLabel(minutes: number | null): string {
  if (minutes === null) {
    return '—';
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `${minutes / 60}h`;
  }
  return `${minutes} min`;
}

function formatMinuteTick(minute: number): string {
  const hrs = Math.floor(minute / 60);
  const mins = minute % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function classifyRunStatus(metrics: SummaryMetrics | null): RasStatus {
  if (!metrics) {
    return 'WARNING';
  }
  const odStatus = classifyDissolvedOxygen(metrics.minOdMgL);
  const fcrStatus = classifyFeedConversion(metrics.finalFcr);
  if (
    odStatus === 'CRITICAL' ||
    fcrStatus === 'CRITICAL' ||
    metrics.criticalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 95
  ) {
    return 'CRITICAL';
  }
  if (
    odStatus === 'WARNING' ||
    fcrStatus === 'WARNING' ||
    metrics.totalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 98
  ) {
    return 'WARNING';
  }
  return 'STABLE';
}

interface ComparisonRow {
  key: string;
  metric: string;
  hint: string;
  valueA: string;
  valueB: string;
  impactText: string;
  tone: 'better' | 'worse' | 'neutral';
}

function evaluateTone(
  delta: number,
  higherIsBetter: boolean
): 'better' | 'worse' | 'neutral' {
  if (Math.abs(delta) < 0.0001) {
    return 'neutral';
  }
  const improved = higherIsBetter ? delta > 0 : delta < 0;
  return improved ? 'better' : 'worse';
}

function buildComparisonRows(data: RunCompareResponse): ComparisonRow[] {
  const metricsA = data.runA.summaryMetrics;
  const metricsB = data.runB.summaryMetrics;

  const minOdA = metricsA?.minOdMgL ?? 0;
  const minOdB = metricsB?.minOdMgL ?? 0;
  const minOdDelta = data.deltas.minOdMgL;
  const odTone = evaluateTone(minOdDelta, true);

  const survivalA = metricsA?.finalSurvivalPct ?? 100;
  const survivalB = metricsB?.finalSurvivalPct ?? 100;
  const survivalDelta = data.deltas.finalSurvivalPct;
  const survivalTone = evaluateTone(survivalDelta, true);

  const mortalityA = Math.max(0, 100 - survivalA);
  const mortalityB = Math.max(0, 100 - survivalB);
  const mortalityDelta = mortalityB - mortalityA;
  const mortalityTone = evaluateTone(mortalityDelta, false);

  const biomassA = metricsA?.finalBiomassKg ?? 0;
  const biomassB = metricsB?.finalBiomassKg ?? 0;
  const biomassDelta = biomassB - biomassA;
  const biomassTone = evaluateTone(biomassDelta, true);

  const fcrA = metricsA?.finalFcr ?? 0;
  const fcrB = metricsB?.finalFcr ?? 0;
  const fcrDelta = data.deltas.finalFcr;
  const fcrTone = evaluateTone(fcrDelta, false);

  const maxCo2A = metricsA?.maxCo2MgL ?? 0;
  const maxCo2B = metricsB?.maxCo2MgL ?? 0;
  const maxCo2Delta = data.deltas.maxCo2MgL;
  const co2Tone = evaluateTone(maxCo2Delta, false);

  const maxNh3A = metricsA?.maxNh3MgL ?? 0;
  const maxNh3B = metricsB?.maxNh3MgL ?? 0;
  const maxNh3Delta = data.deltas.maxNh3MgL;
  const nh3Tone = evaluateTone(maxNh3Delta, false);

  return [
    {
      key: 'minOd',
      metric: 'Oxigênio mínimo (OD)',
      hint: 'Ideal: ≥ 5,0 mg/L · Crítico: < 3,0 mg/L',
      valueA: `${minOdA.toFixed(2)} mg/L`,
      valueB: `${minOdB.toFixed(2)} mg/L`,
      impactText:
        odTone === 'worse'
          ? `↓ ${formatSigned(minOdDelta, 2, ' mg/L')} · Pior: faltou oxigênio para os peixes (risco de hipóxia)`
          : odTone === 'better'
            ? `↑ ${formatSigned(minOdDelta, 2, ' mg/L')} · Melhor: maior margem de segurança respiratória`
            : `= ${formatSigned(minOdDelta, 2, ' mg/L')} · Equivalente entre os cenários`,
      tone: odTone,
    },
    {
      key: 'survival',
      metric: 'Sobrevivência do lote',
      hint: 'Percentual de peixes vivos ao final',
      valueA: `${survivalA.toFixed(1)}%`,
      valueB: `${survivalB.toFixed(1)}%`,
      impactText:
        survivalTone === 'worse'
          ? `↓ ${formatSigned(survivalDelta, 1, '%')} · Pior: maior perda de peixes no ciclo`
          : survivalTone === 'better'
            ? `↑ ${formatSigned(survivalDelta, 1, '%')} · Melhor: maior preservação do lote`
            : `= ${formatSigned(survivalDelta, 1, '%')} · Equivalente entre os cenários`,
      tone: survivalTone,
    },
    {
      key: 'mortality',
      metric: 'Mortalidade acumulada',
      hint: 'Percentual de perdas acumuladas',
      valueA: `${mortalityA.toFixed(1)}%`,
      valueB: `${mortalityB.toFixed(1)}%`,
      impactText:
        mortalityTone === 'worse'
          ? `↑ ${formatSigned(mortalityDelta, 1, '%')} · Pior: aumento nas perdas do ciclo`
          : mortalityTone === 'better'
            ? `↓ ${formatSigned(mortalityDelta, 1, '%')} · Melhor: redução nas perdas do ciclo`
            : `= ${formatSigned(mortalityDelta, 1, '%')} · Equivalente entre os cenários`,
      tone: mortalityTone,
    },
    {
      key: 'biomass',
      metric: 'Biomassa final',
      hint: 'Peso total do lote ao final',
      valueA: `${biomassA.toFixed(1)} kg`,
      valueB: `${biomassB.toFixed(1)} kg`,
      impactText:
        biomassTone === 'worse'
          ? `↓ ${formatSigned(biomassDelta, 1, ' kg')} · Pior: menor ganho de peso total`
          : biomassTone === 'better'
            ? `↑ ${formatSigned(biomassDelta, 1, ' kg')} · Melhor: maior biomassa colhida`
            : `= ${formatSigned(biomassDelta, 1, ' kg')} · Equivalente entre os cenários`,
      tone: biomassTone,
    },
    {
      key: 'fcr',
      metric: 'Conversão Alimentar (CA)',
      hint: 'Ração por kg ganho (menor é melhor)',
      valueA: fcrA.toFixed(2),
      valueB: fcrB.toFixed(2),
      impactText:
        fcrTone === 'worse'
          ? `↑ ${formatSigned(fcrDelta, 2)} · Pior: desperdiça mais ração sem virar peso`
          : fcrTone === 'better'
            ? `↓ ${formatSigned(fcrDelta, 2)} · Melhor: aproveitamento alimentar mais eficiente`
            : `= ${formatSigned(fcrDelta, 2)} · Equivalente entre os cenários`,
      tone: fcrTone,
    },
    {
      key: 'maxCo2',
      metric: 'Gás carbônico máx. (CO₂)',
      hint: 'Ideal: ≤ 10–15 mg/L',
      valueA: `${maxCo2A.toFixed(1)} mg/L`,
      valueB: `${maxCo2B.toFixed(1)} mg/L`,
      impactText:
        co2Tone === 'worse'
          ? `↑ ${formatSigned(maxCo2Delta, 1, ' mg/L')} · Pior: acumulou gás e dificultou a respiração`
          : co2Tone === 'better'
            ? `↓ ${formatSigned(maxCo2Delta, 1, ' mg/L')} · Melhor: desgaseificação mais eficiente`
            : `= ${formatSigned(maxCo2Delta, 1, ' mg/L')} · Equivalente entre os cenários`,
      tone: co2Tone,
    },
    {
      key: 'maxNh3',
      metric: 'Amônia tóxica máx. (NH₃)',
      hint: 'Seguro: < 0,01 mg/L · Tóxico: > 0,02 mg/L',
      valueA: `${maxNh3A.toFixed(3)} mg/L`,
      valueB: `${maxNh3B.toFixed(3)} mg/L`,
      impactText:
        nh3Tone === 'worse'
          ? `↑ ${formatSigned(maxNh3Delta, 3, ' mg/L')} · Pior: água ficou tóxica por falha no biofiltro`
          : nh3Tone === 'better'
            ? `↓ ${formatSigned(maxNh3Delta, 3, ' mg/L')} · Melhor: menor toxicidade nitrogenada`
            : `= ${formatSigned(maxNh3Delta, 3, ' mg/L')} · Equivalente entre os cenários`,
      tone: nh3Tone,
    },
  ];
}

function buildCauseAndEffectNotes(data: RunCompareResponse): string[] {
  const notes: string[] = [];
  const { deltas, runB } = data;
  const metricsB = runB.summaryMetrics;

  if (deltas.minOdMgL < -0.5) {
    notes.push(
      `Queda de oxigênio: o OD mínimo recuou ${Math.abs(deltas.minOdMgL).toFixed(2)} mg/L, atingindo ${metricsB?.minOdMgL.toFixed(2) ?? '—'} mg/L na Simulação 2.`
    );
  }
  if (deltas.maxCo2MgL > 1 || deltas.maxNh3MgL > 0.005) {
    notes.push(
      `Acúmulo de gases e tóxicos: o CO₂ máximo variou ${formatSigned(deltas.maxCo2MgL, 1, ' mg/L')} e a NH₃ máxima variou ${formatSigned(deltas.maxNh3MgL, 3, ' mg/L')}.`
    );
  }
  if (deltas.finalSurvivalPct < -0.5 || deltas.finalFcr > 0.05) {
    notes.push(
      `Impacto no lote: sobrevivência de ${metricsB?.finalSurvivalPct.toFixed(1) ?? '—'}% (${formatSigned(deltas.finalSurvivalPct, 1, '%')}) e CA de ${metricsB?.finalFcr.toFixed(2) ?? '—'} (${formatSigned(deltas.finalFcr, 2)}).`
    );
  }

  if (notes.length === 0) {
    notes.push(
      'Os parâmetros de qualidade de água e desempenho biológico mantiveram-se próximos entre as duas execuções.'
    );
  }

  return notes;
}

function buildPracticalActions(data: RunCompareResponse): string[] {
  const actions: string[] = [];
  const { deltas, runB } = data;
  const metricsB = runB.summaryMetrics;

  if (deltas.minOdMgL < -0.5 || (metricsB?.minOdMgL ?? 6) < 4.0) {
    actions.push(
      'Backup de oxigênio e energia: acionar injeção de O₂ puro em até 20 min durante quedas de aeração.'
    );
  }
  if (deltas.maxCo2MgL > 2 || deltas.maxNh3MgL > 0.01) {
    actions.push(
      'Manutenção preventiva do filtro: programar retrolavagem do filtro mecânico e checar eficiência do biofiltro.'
    );
  }
  if (deltas.finalFcr > 0.05 || deltas.finalSurvivalPct < -1) {
    actions.push(
      'Manejo emergencial: suspender a ração durante janelas críticas de OD e ajustar densidade do lote.'
    );
  }

  if (actions.length === 0) {
    actions.push(
      'Manter os parâmetros operacionais atuais e acompanhar a telemetria preventiva.'
    );
  }

  return actions;
}

interface OdComparisonChartCardProps {
  title: string;
  status: RasStatus;
  points: TelemetryPoint[];
  strokeVar: string;
  dotClass: string;
  isLoading: boolean;
}

function OdComparisonChartCard({
  title,
  status,
  points,
  strokeVar,
  dotClass,
  isLoading,
}: OdComparisonChartCardProps) {
  const maxOd = Math.max(8, ...points.map((p) => p.odMgL + 0.5));

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={cn('h-2.5 w-2.5 rounded-full', dotClass)} aria-hidden={true} />
          <h2 className="text-sm font-bold text-text-primary">{title}</h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-muted">
            Ideal ≥ 5,0 · Alerta 3,0–5,0 · Crítico &lt; 3,0 mg/L
          </span>
          <StatusBadge status={status} />
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-text-muted">Carregando curva de OD...</p>
      ) : points.length === 0 ? (
        <p className="text-xs text-text-muted">
          Sem pontos de telemetria disponíveis para esta simulação.
        </p>
      ) : (
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points}>
              <CartesianGrid
                stroke="var(--border-default)"
                strokeDasharray="3 3"
              />
              <ReferenceArea
                y1={5}
                y2={maxOd}
                fill="var(--status-stable-bg)"
                fillOpacity={0.7}
              />
              <ReferenceArea
                y1={3}
                y2={5}
                fill="var(--status-warning-bg)"
                fillOpacity={0.7}
              />
              <ReferenceArea
                y1={0}
                y2={3}
                fill="var(--status-critical-bg)"
                fillOpacity={0.8}
              />
              <ReferenceLine
                y={5}
                stroke="var(--status-stable-fg)"
                strokeDasharray="4 4"
              />
              <ReferenceLine
                y={3}
                stroke="var(--status-critical-fg)"
                strokeDasharray="4 4"
              />
              <XAxis
                dataKey="simulatedMinute"
                tickFormatter={formatMinuteTick}
                stroke="var(--text-muted)"
                fontSize={12}
              />
              <YAxis
                domain={[0, maxOd]}
                stroke="var(--text-muted)"
                fontSize={12}
                unit=" mg/L"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                }}
                labelFormatter={(label) => `Tempo simulado: ${formatMinuteTick(Number(label))}`}
              />
              <Area
                type="monotone"
                dataKey="odMgL"
                name="OD (mg/L)"
                stroke={strokeVar}
                fill={strokeVar}
                fillOpacity={0.12}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const runA = searchParams.get('runA') ?? '';
  const runB = searchParams.get('runB') ?? '';

  const runsQuery = useQuery({
    queryKey: ['runs', 'COMPLETED'],
    queryFn: () => runsApi.listRuns({ status: 'COMPLETED', limit: 50 }),
  });

  const canCompare = Boolean(runA && runB);

  const compareQuery = useQuery({
    queryKey: ['runs-compare', runA, runB],
    queryFn: () => runsApi.compare(runA, runB),
    enabled: canCompare,
  });

  const snapshotAQuery = useQuery<RunSnapshotResponse>({
    queryKey: ['run-snapshot', runA],
    queryFn: () => runsApi.getSnapshot(runA),
    enabled: Boolean(runA),
  });

  const snapshotBQuery = useQuery<RunSnapshotResponse>({
    queryKey: ['run-snapshot', runB],
    queryFn: () => runsApi.getSnapshot(runB),
    enabled: Boolean(runB),
  });

  const completedRuns = runsQuery.data ?? [];
  const options = [
    { value: '', label: 'Selecione uma execução concluída...' },
    ...completedRuns.map((run) => ({
      value: run.id,
      label: formatRunOptionLabel(run),
    })),
  ];

  function handleSelectChange(param: 'runA' | 'runB', value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(param, value);
    } else {
      next.delete(param);
    }
    setSearchParams(next, { replace: true });
  }

  const rows = compareQuery.data ? buildComparisonRows(compareQuery.data) : [];
  const statusA = classifyRunStatus(
    compareQuery.data?.runA.summaryMetrics ?? snapshotAQuery.data?.summaryMetrics ?? null
  );
  const statusB = classifyRunStatus(
    compareQuery.data?.runB.summaryMetrics ?? snapshotBQuery.data?.summaryMetrics ?? null
  );

  const causeNotes = compareQuery.data ? buildCauseAndEffectNotes(compareQuery.data) : [];
  const actionNotes = compareQuery.data ? buildPracticalActions(compareQuery.data) : [];

  return (
    <PageShell className="space-y-5">
      {/* TopBar em Card branco */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-default bg-bg-subtle px-3 text-xs font-medium text-text-primary transition-colors hover:bg-bg-canvas"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden={true} />
            Voltar
          </Link>
          <div className="space-y-0.5">
            <h1 className="text-lg font-bold text-text-primary">
              Comparar Simulações
            </h1>
            <p className="text-xs text-text-secondary">
              Análise lado a lado de água, sobrevivência e conversão alimentar
            </p>
          </div>
        </div>

        <Link to="/">
          <Button variant="primary" size="sm">
            Nova simulação
          </Button>
        </Link>
      </Card>

      {/* 2 cards de seleção/resumo lado a lado */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="space-y-3 border-brand-primary/50 bg-brand-subtle/20">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-brand-primary">
              <span className="h-2 w-2 rounded-full bg-brand-primary" aria-hidden={true} />
              SIMULAÇÃO 1 · REFERÊNCIA
            </span>
            {runA && <StatusBadge status={statusA} />}
          </div>
          <SelectField
            label="Cenário A"
            value={runA}
            onChange={(e) => handleSelectChange('runA', e.target.value)}
            options={options}
            disabled={runsQuery.isLoading}
          />
          {compareQuery.data && (
            <p className="text-xs text-text-secondary">
              Duração: {formatDurationLabel(compareQuery.data.runA.totalSimulatedMinutes)}
              {snapshotAQuery.data
                ? ` · Temp: ${snapshotAQuery.data.config.batch.waterTempCelsius} °C`
                : ''}
            </p>
          )}
        </Card>

        <Card className="space-y-3 border-border-strong">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-brand-primary-hover">
              <span className="h-2 w-2 rounded-full bg-brand-primary-hover" aria-hidden={true} />
              SIMULAÇÃO 2 · COMPARADA
            </span>
            {runB && <StatusBadge status={statusB} />}
          </div>
          <SelectField
            label="Cenário B"
            value={runB}
            onChange={(e) => handleSelectChange('runB', e.target.value)}
            options={options}
            disabled={runsQuery.isLoading}
          />
          {compareQuery.data && (
            <p className="text-xs text-text-secondary">
              Duração: {formatDurationLabel(compareQuery.data.runB.totalSimulatedMinutes)}
              {snapshotBQuery.data
                ? ` · Temp: ${snapshotBQuery.data.config.batch.waterTempCelsius} °C`
                : ''}
            </p>
          )}
        </Card>
      </div>

      {!canCompare && (
        <Card>
          <p className="text-sm text-text-secondary">
            Selecione a <strong>Simulação 1</strong> e a <strong>Simulação 2</strong>{' '}
            para visualizar a comparação direta dos resultados e as curvas de OD.
          </p>
        </Card>
      )}

      {canCompare && compareQuery.isLoading && (
        <Card>
          <p className="text-sm text-text-secondary">
            Calculando comparação entre os cenários...
          </p>
        </Card>
      )}

      {canCompare && compareQuery.isError && (
        <Card>
          <p className="text-sm text-status-critical-fg">
            Não foi possível carregar a comparação para as execuções selecionadas.
          </p>
        </Card>
      )}

      {compareQuery.data && (
        <>
          {/* Comparação direta dos resultados */}
          <Card className="space-y-4 overflow-x-auto">
            <div className="space-y-0.5">
              <h2 className="text-base font-bold text-text-primary">
                Comparação direta dos resultados
              </h2>
              <p className="text-xs text-text-secondary">
                Cada linha mostra se a mudança melhorou ou piorou a situação do tanque e o que isso significa na prática.
              </p>
            </div>

            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-default bg-bg-subtle text-xs font-semibold text-text-secondary">
                  <th className="px-4 py-2.5">Indicador</th>
                  <th className="px-4 py-2.5 text-brand-primary">Sim. 1 · Referência</th>
                  <th className="px-4 py-2.5 text-brand-primary-hover">Sim. 2 · Comparada</th>
                  <th className="px-4 py-2.5">Diferença e impacto prático</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {rows.map((row) => (
                  <tr key={row.key} className="hover:bg-bg-subtle/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-text-primary">{row.metric}</p>
                      <p className="text-xs text-text-muted">{row.hint}</p>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-brand-primary">
                      {row.valueA}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-text-primary">
                      {row.valueB}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-block rounded-md px-3 py-1.5 text-xs font-medium',
                          row.tone === 'worse'
                            ? 'bg-status-critical-bg text-status-critical-fg'
                            : row.tone === 'better'
                              ? 'bg-status-stable-bg text-status-stable-fg'
                              : 'bg-bg-subtle text-text-secondary'
                        )}
                      >
                        {row.impactText}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* 2 gráficos de OD empilhados */}
          <div className="space-y-4">
            <OdComparisonChartCard
              title={`Simulação 1 · Oxigênio Dissolvido (OD) — ${compareQuery.data.runA.presetId ?? compareQuery.data.runA.id}`}
              status={statusA}
              points={snapshotAQuery.data?.telemetryPoints ?? []}
              strokeVar="var(--brand-primary)"
              dotClass="bg-brand-primary"
              isLoading={snapshotAQuery.isLoading}
            />
            <OdComparisonChartCard
              title={`Simulação 2 · Oxigênio Dissolvido (OD) — ${compareQuery.data.runB.presetId ?? compareQuery.data.runB.id}`}
              status={statusB}
              points={snapshotBQuery.data?.telemetryPoints ?? []}
              strokeVar={
                statusB === 'CRITICAL'
                  ? 'var(--status-critical-fg)'
                  : statusB === 'WARNING'
                    ? 'var(--status-warning-fg)'
                    : 'var(--brand-primary-hover)'
              }
              dotClass="bg-brand-primary-hover"
              isLoading={snapshotBQuery.isLoading}
            />
          </div>

          {/* 2 cards no rodapé lado a lado */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-text-primary">
                  Por que piorou?
                </h2>
                <span className="rounded-full bg-status-critical-bg px-2.5 py-0.5 text-xs font-medium text-status-critical-fg">
                  Causa e Efeito
                </span>
              </div>
              <ul className="list-disc space-y-2 pl-4 text-xs text-text-secondary">
                {causeNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-text-primary">
                  O que ajustar na prática?
                </h2>
                <span className="rounded-full bg-status-stable-bg px-2.5 py-0.5 text-xs font-medium text-status-stable-fg">
                  Ações Recomendadas
                </span>
              </div>
              <ul className="list-disc space-y-2 pl-4 text-xs text-text-secondary">
                {actionNotes.map((action, idx) => (
                  <li key={idx}>{action}</li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </PageShell>
  );
}
