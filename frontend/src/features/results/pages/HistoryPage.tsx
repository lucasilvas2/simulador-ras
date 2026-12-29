import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunSummaryResponse } from '../../../shared/api/types';
import type { RasStatus } from '../../../shared/domain/rasThresholds';
import {
  classifyRunStatus,
  formatPresetLabel,
  formatRunDateTime,
  formatRunDisplayName,
  formatRunDuration,
} from '../../../shared/domain/runLabels';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { cn } from '../../../shared/ui/cn';

type StatusFilter = 'ALL' | RasStatus;

interface CompareTrayProps {
  slotA: RunSummaryResponse | null;
  slotB: RunSummaryResponse | null;
  onClearA: () => void;
  onClearB: () => void;
}

function CompareTray({ slotA, slotB, onClearA, onClearB }: CompareTrayProps) {
  const selectedCount = (slotA ? 1 : 0) + (slotB ? 1 : 0);
  const bothSelected = Boolean(slotA && slotB);

  return (
    <Card
      variant="highlight"
      className="flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-semibold text-text-primary">
          Comparar ({selectedCount}/2):
        </span>

        {slotA ? (
          <span className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary">
            <span>Cenário A: {formatRunDisplayName(slotA)}</span>
            <button
              type="button"
              aria-label="Remover Cenário A"
              onClick={onClearA}
              className="rounded p-0.5 text-text-muted transition-colors hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          </span>
        ) : (
          <span className="inline-flex items-center rounded-lg border border-dashed border-border-strong px-3 py-1.5 text-xs text-text-muted">
            Clique em &quot;+ Comparar&quot; abaixo
          </span>
        )}

        <span className="text-xs font-semibold text-text-muted">vs</span>

        {slotB ? (
          <span className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary">
            <span>Cenário B: {formatRunDisplayName(slotB)}</span>
            <button
              type="button"
              aria-label="Remover Cenário B"
              onClick={onClearB}
              className="rounded p-0.5 text-text-muted transition-colors hover:bg-bg-subtle hover:text-text-primary cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          </span>
        ) : (
          <span className="inline-flex items-center rounded-lg border border-dashed border-border-strong px-3 py-1.5 text-xs text-text-muted">
            Clique em &quot;+ Comparar&quot; abaixo
          </span>
        )}
      </div>

      <div className="shrink-0">
        {bothSelected && slotA && slotB ? (
          <Link
            to={`/comparar?runA=${encodeURIComponent(slotA.id)}&runB=${encodeURIComponent(slotB.id)}`}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-brand-primary px-4 text-xs font-medium text-white transition-colors hover:bg-brand-primary-hover"
          >
            Comparar A vs B →
          </Link>
        ) : (
          <Button variant="secondary" size="sm" disabled>
            {slotA ? 'Selecione Cenário B' : 'Selecione Cenário A'}
          </Button>
        )}
      </div>
    </Card>
  );
}

interface RunHistoryRowProps {
  run: RunSummaryResponse;
  slotAId: string | null;
  slotBId: string | null;
  isFull: boolean;
  onSelect: (run: RunSummaryResponse) => void;
  onClearA: () => void;
  onClearB: () => void;
}

function RunHistoryRow({
  run,
  slotAId,
  slotBId,
  isFull,
  onSelect,
  onClearA,
  onClearB,
}: RunHistoryRowProps) {
  const status = classifyRunStatus(run.summaryMetrics);
  const isA = slotAId === run.id;
  const isB = slotBId === run.id;
  const odMinLabel = run.summaryMetrics
    ? `${run.summaryMetrics.minOdMgL.toFixed(1)} mg/L`
    : '—';
  const survivalLabel = run.summaryMetrics
    ? `${run.summaryMetrics.finalSurvivalPct.toFixed(1)}%`
    : '—';

  return (
    <article>
      <Card className="flex flex-col justify-between gap-4 px-5 py-4 md:flex-row md:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-text-primary">
              {formatRunDisplayName(run)}
            </h2>
            <StatusBadge status={status} />
          </div>
          <p className="text-xs text-text-secondary">
            {formatPresetLabel(run.presetId)} · {formatRunDateTime(run.createdAt)}{' '}
            · Duração: {formatRunDuration(run.totalSimulatedMinutes)} · OD mín:{' '}
            {odMinLabel} · Sobrevivência: {survivalLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isA ? (
            <Button variant="secondary" size="sm" onClick={onClearA}>
              Cenário A · Remover ×
            </Button>
          ) : isB ? (
            <Button variant="secondary" size="sm" onClick={onClearB}>
              Cenário B · Remover ×
            </Button>
          ) : isFull ? (
            <Button variant="secondary" size="sm" disabled>
              Limite 2/2 atingido
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onSelect(run)}
            >
              + Comparar
            </Button>
          )}

          <Link
            to={`/runs/${encodeURIComponent(run.id)}/relatorio`}
            className="inline-flex h-8 items-center justify-center rounded-md bg-brand-primary px-3 text-xs font-medium text-white transition-colors hover:bg-brand-primary-hover"
          >
            Ver relatório →
          </Link>
        </div>
      </Card>
    </article>
  );
}

export function HistoryPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [slotA, setSlotA] = useState<RunSummaryResponse | null>(null);
  const [slotB, setSlotB] = useState<RunSummaryResponse | null>(null);

  const {
    data: runs = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['runs', 'history'],
    queryFn: () => runsApi.listRuns(),
  });

  const completedRuns = runs.filter(
    (run) => run.status === 'COMPLETED' || run.status === 'STOPPED'
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredRuns = completedRuns.filter((run) => {
    const runStatus = classifyRunStatus(run.summaryMetrics);
    if (statusFilter !== 'ALL' && runStatus !== statusFilter) {
      return false;
    }
    if (!normalizedSearch) {
      return true;
    }
    const displayName = formatRunDisplayName(run).toLowerCase();
    const presetLabel = formatPresetLabel(run.presetId).toLowerCase();
    return (
      displayName.includes(normalizedSearch) ||
      presetLabel.includes(normalizedSearch)
    );
  });

  function handleSelectForCompare(run: RunSummaryResponse) {
    if (!slotA) {
      setSlotA(run);
    } else if (!slotB && slotA.id !== run.id) {
      setSlotB(run);
    }
  }

  const filterButtons: Array<{ value: StatusFilter; label: string }> = [
    { value: 'ALL', label: `Todos (${completedRuns.length})` },
    { value: 'STABLE', label: 'Estável' },
    { value: 'WARNING', label: 'Atenção' },
    { value: 'CRITICAL', label: 'Crítico' },
  ];

  return (
    <PageShell>
      <div className="space-y-5">
        {/* TopBar */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Início</span>
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-text-primary">
              Histórico de Simulações
            </h1>
            <p className="text-sm text-text-secondary">
              Consulte simulações concluídas, abra relatórios individuais ou
              selecione até 2 cenários para comparar lado a lado.
            </p>
          </div>

          <Link
            to="/cenarios"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-brand-primary px-4 text-sm font-medium text-white transition-colors hover:bg-brand-primary-hover"
          >
            + Nova simulação
          </Link>
        </div>

        {/* Search & Status Filters */}
        <Card className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden={true}
            />
            <input
              type="search"
              aria-label="Buscar simulações"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Buscar por nome ou cenário..."
              className="h-9 w-full rounded-lg border border-border-default bg-bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filtrar por status"
          >
            {filterButtons.map((filter) => {
              const active = statusFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setStatusFilter(filter.value)}
                  className={cn(
                    'inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer',
                    active
                      ? 'border-brand-primary bg-brand-primary text-white'
                      : 'border-border-default bg-bg-subtle text-text-secondary hover:bg-bg-canvas hover:text-text-primary'
                  )}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </Card>

        {/* CompareTray */}
        {(slotA || slotB) && (
          <CompareTray
            slotA={slotA}
            slotB={slotB}
            onClearA={() => setSlotA(null)}
            onClearB={() => setSlotB(null)}
          />
        )}

        {/* RunsList */}
        {isLoading ? (
          <Card className="p-6 text-sm text-text-secondary">
            Carregando histórico de simulações...
          </Card>
        ) : isError ? (
          <Card className="p-6 text-sm text-status-critical-fg">
            Não foi possível carregar o histórico de simulações.
          </Card>
        ) : completedRuns.length === 0 ? (
          <Card className="space-y-3 p-6 text-center">
            <p className="text-sm text-text-secondary">
              Nenhuma simulação finalizada foi encontrada ainda.
            </p>
            <div>
              <Link
                to="/cenarios"
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand-primary px-4 text-xs font-medium text-white transition-colors hover:bg-brand-primary-hover"
              >
                Explorar cenários prontos →
              </Link>
            </div>
          </Card>
        ) : filteredRuns.length === 0 ? (
          <Card className="p-6 text-center text-sm text-text-secondary">
            Nenhuma simulação corresponde aos filtros aplicados.
          </Card>
        ) : (
          <section aria-label="Lista de simulações" className="space-y-3">
            {filteredRuns.map((run) => (
              <RunHistoryRow
                key={run.id}
                run={run}
                slotAId={slotA?.id ?? null}
                slotBId={slotB?.id ?? null}
                isFull={Boolean(slotA && slotB)}
                onSelect={handleSelectForCompare}
                onClearA={() => setSlotA(null)}
                onClearB={() => setSlotB(null)}
              />
            ))}
          </section>
        )}
      </div>
    </PageShell>
  );
}
