import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, GitCompare } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunCompareResponse, RunSummaryResponse } from '../../../shared/api/types';
import type { RasStatus } from '../../../shared/domain/rasThresholds';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { SelectField } from '../../../shared/ui/SelectField';
import { StatusBadge } from '../../../shared/ui/StatusBadge';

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

function classifyDeltaDirection(
  delta: number,
  higherIsBetter: boolean
): { status: RasStatus; label: string } {
  if (Math.abs(delta) < 0.0001) {
    return { status: 'STABLE', label: 'Equivalente' };
  }
  const improved = higherIsBetter ? delta > 0 : delta < 0;
  return improved
    ? { status: 'STABLE', label: 'Melhor em B' }
    : { status: 'CRITICAL', label: 'Pior em B' };
}

interface DeltaRow {
  key: string;
  metric: string;
  valueA: string;
  valueB: string;
  deltaText: string;
  badge: { status: RasStatus; label: string };
}

function buildDeltaRows(data: RunCompareResponse): DeltaRow[] {
  const metricsA = data.runA.summaryMetrics;
  const metricsB = data.runB.summaryMetrics;

  const biomassA = metricsA?.finalBiomassKg ?? 0;
  const biomassB = metricsB?.finalBiomassKg ?? 0;
  const biomassDelta = biomassB - biomassA;

  const mortalityA = Math.max(0, 100 - (metricsA?.finalSurvivalPct ?? 100));
  const mortalityB = Math.max(0, 100 - (metricsB?.finalSurvivalPct ?? 100));
  const mortalityDelta = mortalityB - mortalityA;

  const fcrA = metricsA?.finalFcr ?? 0;
  const fcrB = metricsB?.finalFcr ?? 0;
  const fcrDelta = data.deltas.finalFcr;

  const minOdA = metricsA?.minOdMgL ?? 0;
  const minOdB = metricsB?.minOdMgL ?? 0;
  const minOdDelta = data.deltas.minOdMgL;

  const maxNh3A = metricsA?.maxNh3MgL ?? 0;
  const maxNh3B = metricsB?.maxNh3MgL ?? 0;
  const maxNh3Delta = data.deltas.maxNh3MgL;

  const maxCo2A = metricsA?.maxCo2MgL ?? 0;
  const maxCo2B = metricsB?.maxCo2MgL ?? 0;
  const maxCo2Delta = data.deltas.maxCo2MgL;

  return [
    {
      key: 'biomass',
      metric: 'Biomassa final',
      valueA: `${biomassA.toFixed(1)} kg`,
      valueB: `${biomassB.toFixed(1)} kg`,
      deltaText: formatSigned(biomassDelta, 1, ' kg'),
      badge: classifyDeltaDirection(biomassDelta, true),
    },
    {
      key: 'mortality',
      metric: 'Mortalidade acumulada',
      valueA: `${mortalityA.toFixed(1)}%`,
      valueB: `${mortalityB.toFixed(1)}%`,
      deltaText: formatSigned(mortalityDelta, 1, '%'),
      badge: classifyDeltaDirection(mortalityDelta, false),
    },
    {
      key: 'fcr',
      metric: 'Conversão Alimentar (CA)',
      valueA: fcrA.toFixed(2),
      valueB: fcrB.toFixed(2),
      deltaText: formatSigned(fcrDelta, 2),
      badge: classifyDeltaDirection(fcrDelta, false),
    },
    {
      key: 'minOd',
      metric: 'OD mínimo',
      valueA: `${minOdA.toFixed(2)} mg/L`,
      valueB: `${minOdB.toFixed(2)} mg/L`,
      deltaText: formatSigned(minOdDelta, 2, ' mg/L'),
      badge: classifyDeltaDirection(minOdDelta, true),
    },
    {
      key: 'maxNh3',
      metric: 'NH₃ máxima',
      valueA: `${maxNh3A.toFixed(3)} mg/L`,
      valueB: `${maxNh3B.toFixed(3)} mg/L`,
      deltaText: formatSigned(maxNh3Delta, 3, ' mg/L'),
      badge: classifyDeltaDirection(maxNh3Delta, false),
    },
    {
      key: 'maxCo2',
      metric: 'CO₂ máximo',
      valueA: `${maxCo2A.toFixed(2)} mg/L`,
      valueB: `${maxCo2B.toFixed(2)} mg/L`,
      deltaText: formatSigned(maxCo2Delta, 2, ' mg/L'),
      badge: classifyDeltaDirection(maxCo2Delta, false),
    },
  ];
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

  const rows = compareQuery.data ? buildDeltaRows(compareQuery.data) : [];

  const visualData = compareQuery.data
    ? [
        {
          indicador: 'Biomassa (kg)',
          cenarioA: Number(
            (compareQuery.data.runA.summaryMetrics?.finalBiomassKg ?? 0).toFixed(1)
          ),
          cenarioB: Number(
            (compareQuery.data.runB.summaryMetrics?.finalBiomassKg ?? 0).toFixed(1)
          ),
        },
        {
          indicador: 'Sobrevivência (%)',
          cenarioA: Number(
            (compareQuery.data.runA.summaryMetrics?.finalSurvivalPct ?? 0).toFixed(1)
          ),
          cenarioB: Number(
            (compareQuery.data.runB.summaryMetrics?.finalSurvivalPct ?? 0).toFixed(1)
          ),
        },
        {
          indicador: 'OD Mínimo (mg/L)',
          cenarioA: Number(
            (compareQuery.data.runA.summaryMetrics?.minOdMgL ?? 0).toFixed(2)
          ),
          cenarioB: Number(
            (compareQuery.data.runB.summaryMetrics?.minOdMgL ?? 0).toFixed(2)
          ),
        },
      ]
    : [];

  return (
    <PageShell className="space-y-6">
      <div className="space-y-1">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden={true} />
          Voltar ao início
        </Link>
        <div className="flex items-center gap-2">
          <GitCompare className="h-6 w-6 text-brand-primary" aria-hidden={true} />
          <h1 className="text-2xl font-bold text-text-primary">
            Comparação Cenário A vs. Cenário B
          </h1>
        </div>
        <p className="text-sm text-text-secondary">
          Compare desempenho biológico, conversão alimentar e estabilidade da água
          entre duas simulações concluídas.
        </p>
      </div>

      {/* Seletores */}
      <Card className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <SelectField
          label="Cenário A"
          value={runA}
          onChange={(e) => handleSelectChange('runA', e.target.value)}
          options={options}
          disabled={runsQuery.isLoading}
        />
        <SelectField
          label="Cenário B"
          value={runB}
          onChange={(e) => handleSelectChange('runB', e.target.value)}
          options={options}
          disabled={runsQuery.isLoading}
        />
      </Card>

      {!canCompare && (
        <Card>
          <p className="text-sm text-text-secondary">
            Selecione o <strong>Cenário A</strong> e o <strong>Cenário B</strong>{' '}
            para visualizar a tabela de deltas e o comparativo visual.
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
          {/* Tabela de Deltas */}
          <Card className="overflow-x-auto p-0">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-default bg-bg-subtle text-xs font-semibold uppercase tracking-wide text-text-muted">
                  <th className="px-6 py-3">Indicador</th>
                  <th className="px-6 py-3">Cenário A</th>
                  <th className="px-6 py-3">Cenário B</th>
                  <th className="px-6 py-3">Delta (B - A)</th>
                  <th className="px-6 py-3">Leitura Biológica</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {rows.map((row) => (
                  <tr key={row.key} className="hover:bg-bg-subtle/50">
                    <td className="px-6 py-3 font-medium text-text-primary">
                      {row.metric}
                    </td>
                    <td className="px-6 py-3 font-mono text-text-secondary">
                      {row.valueA}
                    </td>
                    <td className="px-6 py-3 font-mono text-text-secondary">
                      {row.valueB}
                    </td>
                    <td className="px-6 py-3 font-mono font-semibold text-text-primary">
                      {row.deltaText}
                    </td>
                    <td className="px-6 py-3">
                      <StatusBadge
                        status={row.badge.status}
                        label={row.badge.label}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Comparação Visual */}
          <Card className="space-y-3">
            <h2 className="text-base font-semibold text-text-primary">
              Comparação Visual dos Indicadores-Chave
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={visualData}>
                  <CartesianGrid
                    stroke="var(--border-default)"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="indicador"
                    stroke="var(--text-muted)"
                    fontSize={12}
                  />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="cenarioA"
                    name="Cenário A"
                    fill="var(--brand-primary)"
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="cenarioB"
                    name="Cenário B"
                    fill="var(--status-warning-fg)"
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </PageShell>
  );
}
