import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunSummaryResponse } from '../../../shared/api/types';
import { HistoryPage } from './HistoryPage';

const MOCK_RUNS: RunSummaryResponse[] = [
  {
    id: 'run-uuid-1111-aaaa',
    name: 'Lote Tilápia Estável',
    presetId: 'STABLE',
    tankId: 'tank-1',
    status: 'COMPLETED',
    speedMultiplier: 60,
    totalSimulatedMinutes: 1440,
    summaryMetrics: {
      minOdMgL: 6.2,
      maxNh3MgL: 0.01,
      maxCo2MgL: 8.5,
      maxNo2MgL: 0.1,
      finalBiomassKg: 120.5,
      finalSurvivalPct: 99.1,
      finalFcr: 1.25,
      totalAlertsCount: 0,
      criticalAlertsCount: 0,
    },
    failureReason: null,
    createdAt: '2026-12-28T10:30:00Z',
    startedAt: '2026-12-28T10:30:05Z',
    finishedAt: '2026-12-28T10:35:00Z',
  },
  {
    id: 'run-uuid-2222-bbbb',
    name: null,
    presetId: 'OVERFEEDING',
    tankId: 'tank-1',
    status: 'STOPPED',
    speedMultiplier: 60,
    totalSimulatedMinutes: 720,
    summaryMetrics: {
      minOdMgL: 4.5,
      maxNh3MgL: 0.03,
      maxCo2MgL: 14.0,
      maxNo2MgL: 0.3,
      finalBiomassKg: 110.0,
      finalSurvivalPct: 97.2,
      finalFcr: 1.45,
      totalAlertsCount: 2,
      criticalAlertsCount: 0,
    },
    failureReason: null,
    createdAt: '2026-12-28T14:15:00Z',
    startedAt: '2026-12-28T14:15:05Z',
    finishedAt: '2026-12-28T14:20:00Z',
  },
  {
    id: 'run-uuid-3333-cccc',
    name: 'Teste Blackout Crítico',
    presetId: 'POWER_OUTAGE',
    tankId: 'tank-1',
    status: 'COMPLETED',
    speedMultiplier: 60,
    totalSimulatedMinutes: 480,
    summaryMetrics: {
      minOdMgL: 2.1,
      maxNh3MgL: 0.08,
      maxCo2MgL: 22.0,
      maxNo2MgL: 0.6,
      finalBiomassKg: 95.0,
      finalSurvivalPct: 88.5,
      finalFcr: 2.1,
      totalAlertsCount: 5,
      criticalAlertsCount: 3,
    },
    failureReason: null,
    createdAt: '2026-12-29T08:00:00Z',
    startedAt: '2026-12-29T08:00:05Z',
    finishedAt: '2026-12-29T08:04:00Z',
  },
  {
    id: 'run-uuid-4444-running',
    name: 'Execução em Andamento',
    presetId: 'STABLE',
    tankId: 'tank-1',
    status: 'RUNNING',
    speedMultiplier: 60,
    totalSimulatedMinutes: 60,
    summaryMetrics: null,
    failureReason: null,
    createdAt: '2026-12-29T09:00:00Z',
    startedAt: '2026-12-29T09:00:05Z',
    finishedAt: null,
  },
];

function renderHistoryPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('HistoryPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders friendly run names without UUIDs, filters only COMPLETED/STOPPED runs, and has no checkboxes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(MOCK_RUNS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderHistoryPage();

    expect(
      await screen.findByText('Lote Tilápia Estável')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Superalimentação · 28/12 14:15')
    ).toBeInTheDocument();
    expect(screen.getByText('Teste Blackout Crítico')).toBeInTheDocument();

    // RUNNING run must not be shown
    expect(screen.queryByText('Execução em Andamento')).not.toBeInTheDocument();

    // UUIDs and raw preset keys must never be rendered as visible text
    expect(screen.queryByText(/run-uuid-1111-aaaa/)).not.toBeInTheDocument();
    expect(screen.queryByText(/run-uuid-2222-bbbb/)).not.toBeInTheDocument();
    expect(screen.queryByText(/OVERFEEDING/)).not.toBeInTheDocument();
    expect(screen.queryByText(/POWER_OUTAGE/)).not.toBeInTheDocument();

    // No checkboxes allowed
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    // TopBar navigation links
    expect(screen.getByRole('link', { name: /início/i })).toHaveAttribute(
      'href',
      '/'
    );
    expect(
      screen.getByRole('link', { name: /\+ nova simulação/i })
    ).toHaveAttribute('href', '/cenarios');
  });

  it('filters runs by text search and semiotic status pills', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(MOCK_RUNS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderHistoryPage();
    await screen.findByText('Lote Tilápia Estável');

    // Filter by status: Crítico
    fireEvent.click(screen.getByRole('button', { name: /^Crítico$/i }));
    expect(screen.getByText('Teste Blackout Crítico')).toBeInTheDocument();
    expect(screen.queryByText('Lote Tilápia Estável')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Superalimentação · 28/12 14:15')
    ).not.toBeInTheDocument();

    // Back to Todos (3)
    fireEvent.click(screen.getByRole('button', { name: /Todos \(3\)/i }));
    expect(screen.getByText('Lote Tilápia Estável')).toBeInTheDocument();

    // Search by preset label
    const searchInput = screen.getByRole('searchbox');
    fireEvent.change(searchInput, { target: { value: 'Superalimentação' } });
    expect(
      screen.getByText('Superalimentação · 28/12 14:15')
    ).toBeInTheDocument();
    expect(screen.queryByText('Lote Tilápia Estável')).not.toBeInTheDocument();
  });

  it('supports 0/2 -> 1/2 -> 2/2 slot selection, keeps Ver relatório always active, and frees slots on removal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(MOCK_RUNS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderHistoryPage();
    await screen.findByText('Lote Tilápia Estável');

    // State 0/2: CompareTray is hidden; all 3 rows have "+ Comparar" and "Ver relatório →"
    expect(screen.queryByText(/Comparar \(/)).not.toBeInTheDocument();
    const reportLinks0 = screen.getAllByRole('link', {
      name: /ver relatório/i,
    });
    expect(reportLinks0).toHaveLength(3);
    expect(reportLinks0[0]).toHaveAttribute(
      'href',
      '/runs/run-uuid-1111-aaaa/relatorio'
    );

    // Click "+ Comparar" on first row -> State 1/2
    const compareButtons0 = screen.getAllByRole('button', {
      name: /\+ comparar/i,
    });
    expect(compareButtons0).toHaveLength(3);
    fireEvent.click(compareButtons0[0]);

    expect(screen.getByText('Comparar (1/2):')).toBeInTheDocument();
    expect(screen.getByText(/Cenário A:/)).toBeInTheDocument();
    expect(
      screen.getByText(/Clique em "\+ Comparar" abaixo/i)
    ).toBeInTheDocument();
    const selectBButton = screen.getByRole('button', {
      name: /selecione cenário b/i,
    });
    expect(selectBButton).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /cenário a · remover/i })
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: /ver relatório/i })
    ).toHaveLength(3);

    // Click "+ Comparar" on next available row (row 2) -> State 2/2
    const compareButtons1 = screen.getAllByRole('button', {
      name: /\+ comparar/i,
    });
    expect(compareButtons1).toHaveLength(2);
    fireEvent.click(compareButtons1[0]);

    expect(screen.getByText('Comparar (2/2):')).toBeInTheDocument();
    expect(screen.getByText(/Cenário B:/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /cenário b · remover/i })
    ).toBeInTheDocument();

    // Third row must show disabled "Limite 2/2 atingido"
    const limitButton = screen.getByRole('button', {
      name: /limite 2\/2 atingido/i,
    });
    expect(limitButton).toBeDisabled();

    // Active CTA "Comparar A vs B →"
    const compareCta = screen.getByRole('link', {
      name: /comparar a vs b/i,
    });
    expect(compareCta).toHaveAttribute(
      'href',
      '/comparar?runA=run-uuid-1111-aaaa&runB=run-uuid-2222-bbbb'
    );

    // "Ver relatório →" remains visible and active on all 3 rows
    const reportLinks2 = screen.getAllByRole('link', {
      name: /ver relatório/i,
    });
    expect(reportLinks2).toHaveLength(3);

    // Remove Slot A via tray button (aria-label="Remover Cenário A") -> back to 1/2
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover Cenário A' })
    );
    expect(screen.getByText('Comparar (1/2):')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /limite 2\/2 atingido/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /\+ comparar/i })
    ).toHaveLength(2);

    // Remove Slot B via row button -> back to 0/2
    const rowRemoveB = screen.getByRole('button', {
      name: /cenário b · remover/i,
    });
    const rowContainer = rowRemoveB.closest('article');
    expect(rowContainer).not.toBeNull();
    expect(
      within(rowContainer!).getByRole('link', { name: /ver relatório/i })
    ).toHaveAttribute('href', '/runs/run-uuid-2222-bbbb/relatorio');

    await Promise.resolve();
    fireEvent.click(rowRemoveB);
    expect(screen.queryByText(/Comparar \(/)).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /\+ comparar/i })
    ).toHaveLength(3);
  });
});
