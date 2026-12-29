import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';

const HERO_STEPS = [
  {
    step: '1.',
    title: 'Escolha ou monte um cenário',
    description: 'Use um caso real pronto ou ajuste seu próprio tanque.',
  },
  {
    step: '2.',
    title: 'Acompanhe em tempo acelerado',
    description: 'Observe alertas, oxigênio e ações corretivas passo a passo.',
  },
  {
    step: '3.',
    title: 'Compare resultados',
    description: 'Veja lado a lado o impacto de cada decisão no lote.',
  },
] as const;

export function WelcomePage() {
  const { data: recentRuns = [], isLoading } = useQuery({
    queryKey: ['runs', 'recent', 'COMPLETED'],
    queryFn: () => runsApi.listRuns({ status: 'COMPLETED', limit: 20 }),
  });

  const completedLabel = isLoading
    ? 'Carregando...'
    : `${recentRuns.length} ${recentRuns.length === 1 ? 'concluída' : 'concluídas'}`;

  return (
    <PageShell>
      <div className="space-y-6">
        {/* WelcomeHero */}
        <Card className="space-y-5 p-7">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-[26px]">
              Olá! O que você gostaria de testar no tanque hoje?
            </h1>
            <p className="text-sm leading-relaxed text-text-secondary">
              Aqui você pode simular o comportamento de um tanque de tilápias
              sem risco real de perda. Veja como oxigênio, amônia e alimentação
              reagem a imprevistos antes de tomar decisões na prática.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {HERO_STEPS.map((item) => (
              <div
                key={item.step}
                className="flex items-start gap-2.5 rounded-lg bg-bg-subtle px-3.5 py-3"
              >
                <span className="text-sm font-bold text-brand-primary">
                  {item.step}
                </span>
                <div className="space-y-0.5">
                  <h2 className="text-xs font-semibold text-text-primary">
                    {item.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-text-secondary">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* MethodologyBridge */}
          <div className="flex flex-col justify-between gap-2 rounded-lg border border-border-default bg-bg-subtle px-3.5 py-2 sm:flex-row sm:items-center">
            <span className="text-xs text-text-secondary">
              Digital Twin RAS · Base técnica Embrapa, FAO e CMFRI
            </span>
            <Link
              to="/metodologia"
              className="text-xs font-semibold text-brand-primary hover:underline"
            >
              Entenda os cálculos e a arquitetura distribuída →
            </Link>
          </div>
        </Card>

        {/* IntentChoices */}
        <section
          aria-label="Escolha como iniciar sua simulação"
          className="grid gap-5 md:grid-cols-2"
        >
          <Card
            variant="highlight"
            className="flex flex-col justify-between gap-5 p-6"
          >
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-text-primary">
                Quero testar um cenário pronto
              </h2>
              <p className="text-sm leading-relaxed text-text-secondary">
                Ideal se você está começando ou quer observar situações clássicas
                como falta de energia, superalimentação ou filtro saturado.
              </p>
              <p className="text-xs text-brand-primary">
                Ex.: &quot;E se faltar energia por 1 hora?&quot; · &quot;E se eu
                alimentar demais?&quot;
              </p>
            </div>

            <div>
              <Link
                to="/cenarios"
                className="inline-flex h-10 items-center justify-center rounded-lg bg-brand-primary px-4 text-sm font-medium text-white transition-colors hover:bg-brand-primary-hover"
              >
                Explorar cenários prontos →
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col justify-between gap-5 p-6">
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-text-primary">
                Quero montar meu próprio cenário
              </h2>
              <p className="text-sm leading-relaxed text-text-secondary">
                Para testar hipóteses específicas: defina o volume do seu
                tanque, quantidade de peixes, temperatura e programe falhas no
                horário que quiser.
              </p>
              <p className="text-xs text-text-muted">
                Inclui cálculo preventivo antes de iniciar a simulação.
              </p>
            </div>

            <div>
              <Link
                to="/configurar"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-bg-surface px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-subtle"
              >
                Criar cenário personalizado →
              </Link>
            </div>
          </Card>
        </section>

        {/* RecentSimulations */}
        <Card className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status="STABLE" label={completedLabel} />
            <span className="text-xs text-text-secondary">
              Já rodou simulações antes? Reabra resultados anteriores ou compare
              cenários lado a lado.
            </span>
          </div>

          <Link
            to="/comparar"
            className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-bg-surface px-3 text-xs font-medium text-text-primary transition-colors hover:bg-bg-subtle"
          >
            Ver histórico e comparar
          </Link>
        </Card>
      </div>
    </PageShell>
  );
}
