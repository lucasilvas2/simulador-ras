import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Clock,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunSummaryResponse } from '../../../shared/api/types';
import { classifyDissolvedOxygen } from '../../../shared/domain/rasThresholds';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';

const HERO_STEPS = [
  {
    step: '1',
    title: 'Escolha ou configure',
    description:
      'Parta de um cenário canônico (queda de energia, superdensidade) ou ajuste tanque, lote e falhas.',
  },
  {
    step: '2',
    title: 'Acompanhe ao vivo',
    description:
      'Observe Oxigênio Dissolvido (mg/L), NH₃ e biomassa em tempo real, altere velocidade ou intervenha.',
  },
  {
    step: '3',
    title: 'Analise e compare',
    description:
      'Avalie o veredito biológico no relatório final e compare métricas lado a lado entre execuções.',
  },
] as const;

function formatRunDate(isoDate: string | null): string {
  if (!isoDate) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

function RecentRunItem({ run }: { run: RunSummaryResponse }) {
  const minOd = run.summaryMetrics?.minOdMgL;
  const badgeStatus =
    minOd !== undefined ? classifyDissolvedOxygen(minOd) : 'STABLE';

  return (
    <Link
      to={`/runs/${run.id}/relatorio`}
      className="flex items-center justify-between gap-4 rounded-lg border border-border-default bg-bg-surface px-4 py-3 transition-colors hover:border-brand-primary/40 hover:bg-brand-subtle"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-text-primary">
          {run.presetId ? `Preset: ${run.presetId}` : 'Cenário Personalizado'}
        </p>
        <p className="mt-0.5 flex items-center gap-2 text-xs text-text-muted">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
          <span>{formatRunDate(run.finishedAt ?? run.createdAt)}</span>
          {run.totalSimulatedMinutes !== null && (
            <span className="font-mono">· {run.totalSimulatedMinutes} min</span>
          )}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {minOd !== undefined && (
          <span className="font-mono text-xs text-text-secondary">
            OD mín {minOd.toFixed(2)} mg/L
          </span>
        )}
        <StatusBadge status={badgeStatus} />
      </div>
    </Link>
  );
}

export function WelcomePage() {
  const { data: recentRuns = [], isLoading } = useQuery({
    queryKey: ['runs', 'recent', 'COMPLETED'],
    queryFn: () => runsApi.listRuns({ status: 'COMPLETED', limit: 5 }),
  });

  return (
    <PageShell>
      <div className="space-y-8">
        {/* WelcomeHero */}
        <section aria-labelledby="welcome-hero-heading" className="space-y-6">
          <div className="max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/20 bg-brand-subtle px-3 py-1 text-xs font-medium text-brand-primary">
              <Activity className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Simulador de Sistema de Recirculação em Aquicultura</span>
            </span>
            <h1
              id="welcome-hero-heading"
              className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl"
            >
              Teste a resiliência do seu tanque de tilápia antes que a falha
              aconteça
            </h1>
            <p className="text-base leading-relaxed text-text-secondary">
              Simule dinâmica de Oxigênio Dissolvido (mg/L), amônia tóxica,
              densidade de estocagem (kg/m³) e intervenções operacionais em um
              Digital Twin orientado a eventos.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {HERO_STEPS.map((item) => (
              <Card key={item.step} variant="subtle" className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-white">
                    {item.step}
                  </span>
                  <h2 className="text-sm font-semibold text-text-primary">
                    {item.title}
                  </h2>
                </div>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {item.description}
                </p>
              </Card>
            ))}
          </div>
        </section>

        {/* MethodologyBridge */}
        <Card
          variant="highlight"
          className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bg-surface text-brand-primary shadow-xs">
              <BookOpen className="h-5 w-5" aria-hidden={true} />
            </span>
            <div>
              <p className="text-sm font-semibold text-text-primary">
                Digital Twin RAS · Base técnica Embrapa, FAO e CMFRI
              </p>
              <p className="text-xs text-text-secondary">
                Consulte os limiares biológicos, equações simplificadas e a
                arquitetura distribuída antes de iniciar.
              </p>
            </div>
          </div>

          <Link
            to="/metodologia"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-brand-primary/30 bg-bg-surface px-3.5 py-2 text-xs font-medium text-brand-primary transition-colors hover:bg-bg-subtle"
          >
            <span>Ver metodologia e arquitetura</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden={true} />
          </Link>
        </Card>

        {/* Two Intention Cards */}
        <section
          aria-labelledby="start-paths-heading"
          className="grid gap-6 md:grid-cols-2"
        >
          <h2 id="start-paths-heading" className="sr-only">
            Escolha como iniciar sua simulação
          </h2>

          <Card className="flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-subtle text-brand-primary">
                <Sparkles className="h-5 w-5" aria-hidden={true} />
              </span>
              <div className="space-y-1.5">
                <h3 className="text-lg font-semibold text-text-primary">
                  Cenário Pronto
                </h3>
                <p className="text-sm leading-relaxed text-text-secondary">
                  Comece em segundos com hipóteses validadas: Cenário Base,
                  Queda de Energia, Superdensidade ou Superalimentação.
                </p>
              </div>
            </div>

            <div>
              <Link
                to="/cenarios"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-primary px-4 text-sm font-medium text-white transition-colors hover:bg-brand-primary-hover"
              >
                <span>Explorar Cenário Pronto</span>
                <ArrowRight className="h-4 w-4" aria-hidden={true} />
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-bg-subtle text-text-primary">
                <SlidersHorizontal className="h-5 w-5" aria-hidden={true} />
              </span>
              <div className="space-y-1.5">
                <h3 className="text-lg font-semibold text-text-primary">
                  Cenário Personalizado
                </h3>
                <p className="text-sm leading-relaxed text-text-secondary">
                  Configure tanque, biomassa inicial, temperatura (°C), manejo
                  alimentar e agende falhas personalizadas passo a passo.
                </p>
              </div>
            </div>

            <div>
              <Link
                to="/configurar"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border-strong bg-bg-surface px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-subtle"
              >
                <span>Montar Cenário Personalizado</span>
                <ArrowRight className="h-4 w-4" aria-hidden={true} />
              </Link>
            </div>
          </Card>
        </section>

        {/* Recent Completed Runs */}
        <section aria-labelledby="recent-runs-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2
              id="recent-runs-heading"
              className="text-sm font-semibold text-text-primary"
            >
              Simulações recentes concluídas
            </h2>
            {recentRuns.length >= 2 && (
              <Link
                to="/comparar"
                className="text-xs font-medium text-brand-primary hover:underline"
              >
                Comparar execuções →
              </Link>
            )}
          </div>

          {isLoading ? (
            <Card variant="subtle" className="text-xs text-text-muted">
              Carregando simulações recentes...
            </Card>
          ) : recentRuns.length === 0 ? (
            <Card variant="subtle" className="text-xs text-text-muted">
              Nenhuma simulação concluída ainda. Inicie um Cenário Pronto ou
              Personalizado acima.
            </Card>
          ) : (
            <div className="grid gap-2.5">
              {recentRuns.map((run) => (
                <RecentRunItem key={run.id} run={run} />
              ))}
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}
