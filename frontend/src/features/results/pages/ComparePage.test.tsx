import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';
import type {
  RunCompareResponse,
  RunSummaryResponse,
} from '../../../shared/api/types';
import { ComparePage } from './ComparePage';

const RUN_A: RunSummaryResponse = {
  id: 'run-base',
  presetId: 'preset-base',
  tankId: 'tank-1',
  status: 'COMPLETED',
  speedMultiplier: 1,
  totalSimulatedMinutes: 120,
  summaryMetrics: {
    minOdMgL: 5.8,
    maxNh3MgL: 0.012,
    maxCo2MgL: 8.5,
    maxNo2MgL: 0.1,
    finalBiomassKg: 145.0,
    finalSurvivalPct: 99.0,
    finalFcr: 1.25,
    totalAlertsCount: 0,
    criticalAlertsCount: 0,
  },
  failureReason: null,
  createdAt: '2026-12-28T10:00:00Z',
  startedAt: '2026-12-28T10:00:01Z',
  finishedAt: '2026-12-28T10:02:01Z',
};

const RUN_B: RunSummaryResponse = {
  id: 'run-falha',
  presetId: 'preset-blackout',
  tankId: 'tank-1',
  status: 'COMPLETED',
  speedMultiplier: 2,
  totalSimulatedMinutes: 120,
  summaryMetrics: {
    minOdMgL: 2.1,
    maxNh3MgL: 0.045,
    maxCo2MgL: 16.2,
    maxNo2MgL: 0.25,
    finalBiomassKg: 132.5,
    finalSurvivalPct: 91.5,
    finalFcr: 1.48,
    totalAlertsCount: 4,
    criticalAlertsCount: 2,
  },
  failureReason: null,
  createdAt: '2026-12-28T11:00:00Z',
  startedAt: '2026-12-28T11:00:01Z',
  finishedAt: '2026-12-28T11:01:01Z',
};

const COMPARE_RESPONSE: RunCompareResponse = {
  runA: RUN_A,
  runB: RUN_B,
  deltas: {
    minOdMgL: -3.7,
    finalSurvivalPct: -7.5,
    finalFcr: 0.23,
    maxCo2MgL: 7.7,
    maxNh3MgL: 0.033,
  },
};

const server = setupServer(
  http.get('/api/runs', ({ request }) => {
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    if (status === 'COMPLETED') {
      return HttpResponse.json([RUN_A, RUN_B]);
    }
    return HttpResponse.json([]);
  }),
  http.get('/api/runs/compare', ({ request }) => {
    const url = new URL(request.url);
    const runA = url.searchParams.get('runA');
    const runB = url.searchParams.get('runB');
    if (runA === 'run-base' && runB === 'run-falha') {
      return HttpResponse.json(COMPARE_RESPONSE);
    }
    return HttpResponse.json({ message: 'Not found' }, { status: 404 });
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderComparePage(initialEntry = '/comparar?runA=run-base&runB=run-falha') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/comparar" element={<ComparePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ComparePage', () => {
  it('renderiza os deltas de biomassa final, mortalidade acumulada e CA entre Cenário A e Cenário B', async () => {
    renderComparePage();

    await waitFor(() => {
      expect(screen.getByText(/Biomassa final/i)).toBeInTheDocument();
    });

    // Seletores de Cenário A e Cenário B
    expect(screen.getByLabelText(/Cenário A/i)).toHaveValue('run-base');
    expect(screen.getByLabelText(/Cenário B/i)).toHaveValue('run-falha');

    // Biomassa final: 145.0 kg vs 132.5 kg -> delta -12.5 kg
    expect(screen.getByText(/145\.0 kg/i)).toBeInTheDocument();
    expect(screen.getByText(/132\.5 kg/i)).toBeInTheDocument();
    expect(screen.getByText(/-12\.5 kg/i)).toBeInTheDocument();

    // Mortalidade acumulada: 1.0% vs 8.5% -> delta +7.5%
    expect(screen.getByText(/Mortalidade acumulada/i)).toBeInTheDocument();
    expect(screen.getByText(/1\.0%/i)).toBeInTheDocument();
    expect(screen.getByText(/8\.5%/i)).toBeInTheDocument();
    expect(screen.getByText(/\+7\.5%/i)).toBeInTheDocument();

    // Conversão Alimentar (CA): 1.25 vs 1.48 -> delta +0.23
    expect(screen.getByText(/Conversão Alimentar \(CA\)/i)).toBeInTheDocument();
    expect(screen.getByText('1.25')).toBeInTheDocument();
    expect(screen.getByText('1.48')).toBeInTheDocument();
    expect(screen.getByText('+0.23')).toBeInTheDocument();
  });
});
