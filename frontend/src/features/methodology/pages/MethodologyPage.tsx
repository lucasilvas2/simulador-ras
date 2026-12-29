import { ArrowLeft, ArrowRight, Cpu, FlaskConical, Gauge, HelpCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '../../../shared/ui/Card';
import { HelpTooltip } from '../../../shared/ui/HelpTooltip';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';

const CRITICAL_PARAMETERS = [
  {
    name: 'Oxigênio Dissolvido (OD)',
    unit: 'mg/L',
    stable: '≥ 5,0 mg/L',
    warning: '3,0 – 4,9 mg/L',
    critical: '< 3,0 mg/L',
    note: 'Principal fator limitante imediato em falhas de aeração.',
  },
  {
    name: 'Amônia Não-Ionizada (NH₃)',
    unit: 'mg/L',
    stable: '< 0,02 mg/L',
    warning: '0,02 – 0,05 mg/L',
    critical: '> 0,05 mg/L',
    note: 'Fração tóxica do TAN dependente de pH e temperatura (°C).',
  },
  {
    name: 'Conversão Alimentar (CA)',
    unit: 'kg ração / kg ganho',
    stable: '≤ 1,30',
    warning: '1,31 – 1,55',
    critical: '> 1,55',
    note: 'Reflete eficiência alimentar e impacto de superalimentação.',
  },
] as const;

const EQUATIONS = [
  {
    title: 'Balanço de Oxigênio Dissolvido (por minuto simulado)',
    formula: 'd(OD)/dt = k_aeração · (OD_sat(T) - OD) - (MO_peixes + MO_biofiltro + MO_ração)',
    description:
      'Quando a aeração é desligada, k_aeração cai para zero e o consumo metabólico reduz o OD rapidamente.',
  },
  {
    title: 'Fração Tóxica de Amônia (NH₃)',
    formula: 'pKa = 0.09018 + 2729.92 / (T_K) ;  f_NH3 = 1 / (1 + 10^(pKa - pH))',
    description:
      'Elevações de temperatura ou pH deslocam o equilíbrio do TAN para a forma não-ionizada (NH₃).',
  },
  {
    title: 'Densidade de Estocagem',
    formula: 'Densidade (kg/m³) = (N_peixes · Peso_médio_g / 1000) / Volume_tanque_m³',
    description:
      'Densidades acima da capacidade do tanque amplificam demanda de oxigênio e acúmulo de metabólitos.',
  },
] as const;

const ARCHITECTURE_LAYERS = [
  {
    service: 'React SPA (frontend)',
    role: 'Validação de entrada, console ao vivo via SSE, gráficos sincronizados e comparação A vs. B.',
  },
  {
    service: 'core-api (Java 21 + Spring Boot)',
    role: 'Orquestração de execuções, persistência (PostgreSQL), cache/estado (Redis) e streaming SSE.',
  },
  {
    service: 'RabbitMQ (Mensageria)',
    role: 'Transporte assíncrono de comandos de controle, falhas/intervenções e telemetria minuto a minuto.',
  },
  {
    service: 'simulation-engine (Go)',
    role: 'Motor concorrente de simulação biológica e físico-química em passos discretos.',
  },
] as const;

export function MethodologyPage() {
  return (
    <PageShell>
      <div className="space-y-8">
        {/* TopBar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-default pb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden={true} />
            <span>Voltar ao simulador</span>
          </Link>

          <Link
            to="/cenarios"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-primary px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-primary-hover"
          >
            <span>Explorar cenários</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden={true} />
          </Link>
        </div>

        <header className="max-w-3xl space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Metodologia Biológica &amp; Arquitetura Distribuída
          </h1>
          <p className="text-sm leading-relaxed text-text-secondary">
            Referência técnica do Digital Twin para cultivo de tilápia-do-nilo em
            Sistema de Recirculação em Aquicultura (RAS), fundamentada em
            diretrizes da Embrapa, FAO e CMFRI.
          </p>
        </header>

        {/* Bloco 1: Parâmetros Críticos RAS */}
        <section aria-labelledby="block-params-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-brand-primary" aria-hidden={true} />
            <h2
              id="block-params-heading"
              className="text-lg font-semibold text-text-primary"
            >
              1. Parâmetros Críticos RAS e Faixas Operacionais
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {CRITICAL_PARAMETERS.map((param) => (
              <Card key={param.name} className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-text-primary">
                    {param.name}
                  </h3>
                  <p className="font-mono text-xs text-text-muted">
                    Unidade: {param.unit}
                  </p>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status="STABLE" />
                    <span className="font-mono text-text-primary">
                      {param.stable}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status="WARNING" />
                    <span className="font-mono text-text-primary">
                      {param.warning}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status="CRITICAL" />
                    <span className="font-mono text-text-primary">
                      {param.critical}
                    </span>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-text-secondary">
                  {param.note}
                </p>
              </Card>
            ))}
          </div>
        </section>

        {/* Bloco 2: Equações Simplificadas */}
        <section aria-labelledby="block-equations-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <FlaskConical
              className="h-5 w-5 text-brand-primary"
              aria-hidden={true}
            />
            <h2
              id="block-equations-heading"
              className="text-lg font-semibold text-text-primary"
            >
              2. Equações Simplificadas do Modelo
            </h2>
          </div>

          <div className="grid gap-4">
            {EQUATIONS.map((eq) => (
              <Card key={eq.title} className="space-y-2.5">
                <h3 className="text-sm font-semibold text-text-primary">
                  {eq.title}
                </h3>
                <pre className="overflow-x-auto rounded-lg border border-border-default bg-bg-subtle px-4 py-3 font-mono text-xs text-text-primary">
                  <code>{eq.formula}</code>
                </pre>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {eq.description}
                </p>
              </Card>
            ))}
          </div>
        </section>

        {/* Bloco 3: Arquitetura Distribuída */}
        <section aria-labelledby="block-arch-heading" className="space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-brand-primary" aria-hidden={true} />
            <h2
              id="block-arch-heading"
              className="text-lg font-semibold text-text-primary"
            >
              3. Arquitetura Distribuída do Simulador
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {ARCHITECTURE_LAYERS.map((layer) => (
              <Card key={layer.service} variant="subtle" className="space-y-1.5">
                <h3 className="font-mono text-xs font-semibold text-brand-primary">
                  {layer.service}
                </h3>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {layer.role}
                </p>
              </Card>
            ))}
          </div>
        </section>

        {/* Bloco 4: Exemplo de HelpTooltip */}
        <section aria-labelledby="block-tooltip-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <HelpCircle
              className="h-5 w-5 text-brand-primary"
              aria-hidden={true}
            />
            <h2
              id="block-tooltip-heading"
              className="text-lg font-semibold text-text-primary"
            >
              4. Ajuda Contextual nos Parâmetros
            </h2>
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-text-primary">
                  Oxigênio Dissolvido (mg/L)
                </span>
                <HelpTooltip
                  label="Ajuda de exemplo sobre Oxigênio Dissolvido"
                  text="Valores iguais ou superiores a 5,0 mg/L mantêm a tilápia em zona de conforto. Abaixo de 3,0 mg/L há risco agudo de hipóxia e mortalidade."
                />
              </div>
              <p className="text-xs text-text-secondary">
                Passe o mouse ou foque o ícone de interrogação (?) ao lado dos
                campos de configuração para consultar limites biológicos sem
                sair da tela.
              </p>
            </div>
          </Card>
        </section>
      </div>
    </PageShell>
  );
}
