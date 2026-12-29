import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import type { CreateRunRequest, PresetResponse } from '../../../shared/api/types';
import { PresetsPage } from './PresetsPage';

const MOCK_PRESETS: PresetResponse[] = [
  {
    id: 'preset-base',
    name: 'Cenário Base',
    description: 'Operação nominal com aeração contínua e densidade equilibrada.',
    defaultTankId: 'tank-1',
    batchConfig: {
      fishCount: 800,
      initialAvgWeightGrams: 180,
      waterTempCelsius: 28,
      ph: 7.2,
      alkalinityMgLCaCO3: 100,
      dailyFeedRatePercent: 3.0,
      feedMealsPerDay: 4,
      proteinPercent: 32,
    },
    durationSimulatedMinutes: 60,
    scheduledFaults: [],
  },
  {
    id: 'preset-blackout',
    name: 'Queda de Energia',
    description: 'Interrupção programada da aeração para avaliar queda de OD.',
    defaultTankId: 'tank-1',
    batchConfig: {
      fishCount: 1000,
      initialAvgWeightGrams: 200,
      waterTempCelsius: 28.5,
      ph: 7.1,
      alkalinityMgLCaCO3: 90,
      dailyFeedRatePercent: 3.2,
      feedMealsPerDay: 4,
      proteinPercent: 32,
    },
    durationSimulatedMinutes: 120,
    scheduledFaults: [
      {
        type: 'AERATION_OFF',
        startMinute: 45,
        durationMinutes: 30,
      },
    ],
  },
];

let capturedCreateBody: CreateRunRequest | null = null;

const server = setupServer(
  http.get('/api/presets', () => {
    return HttpResponse.json(MOCK_PRESETS);
  }),
  http.post('/api/runs', async ({ request }) => {
    capturedCreateBody = (await request.json()) as CreateRunRequest;
    return HttpResponse.json(
      { runId: 'run-123', status: 'PENDING' },
      { status: 201 }
    );
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  capturedCreateBody = null;
});
afterAll(() => server.close());

function renderPresetsPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/cenarios']}>
        <Routes>
          <Route path="/cenarios" element={<PresetsPage />} />
          <Route
            path="/runs/:runId"
            element={<div>Live Run View: run-123</div>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('PresetsPage', () => {
  it('lists presets, allows selecting one, adjusting duration and starting a run to /runs/:runId', async () => {
    renderPresetsPage();

    const blackoutCard = await screen.findByRole('button', {
      name: /queda de energia/i,
    });
    expect(
      screen.getByRole('button', { name: /cenário base/i })
    ).toBeInTheDocument();

    fireEvent.click(blackoutCard);

    // Select 12 horas duration preset (720 min)
    const duration12h = screen.getByRole('button', { name: '12 horas' });
    fireEvent.click(duration12h);

    const startButton = screen.getByRole('button', {
      name: /iniciar simulação/i,
    });
    fireEvent.click(startButton);

    await waitFor(() => {
      expect(screen.getByText('Live Run View: run-123')).toBeInTheDocument();
    });

    expect(capturedCreateBody).toEqual({
      name: null,
      presetId: 'preset-blackout',
      durationSimulatedMinutes: 720,
    });
  });

  it('sends trimmed simulation name when provided', async () => {
    renderPresetsPage();

    const nameInput = await screen.findByLabelText(/nome da simulação \(opcional\)/i);
    fireEvent.change(nameInput, { target: { value: '  Teste Aeração 50%  ' } });

    const startButton = screen.getByRole('button', {
      name: /iniciar simulação/i,
    });
    fireEvent.click(startButton);

    await waitFor(() => {
      expect(screen.getByText('Live Run View: run-123')).toBeInTheDocument();
    });

    expect(capturedCreateBody).toEqual({
      name: 'Teste Aeração 50%',
      presetId: 'preset-base',
      durationSimulatedMinutes: 60,
    });
  });

  it('sends name as null when simulation name has only spaces', async () => {
    renderPresetsPage();

    const nameInput = await screen.findByLabelText(/nome da simulação \(opcional\)/i);
    fireEvent.change(nameInput, { target: { value: '   ' } });

    const startButton = screen.getByRole('button', {
      name: /iniciar simulação/i,
    });
    fireEvent.click(startButton);

    await waitFor(() => {
      expect(screen.getByText('Live Run View: run-123')).toBeInTheDocument();
    });

    expect(capturedCreateBody).toEqual({
      name: null,
      presetId: 'preset-base',
      durationSimulatedMinutes: 60,
    });
  });

  it('blocks submission when duration is shorter than a scheduled fault startMinute', async () => {
    renderPresetsPage();

    const blackoutCard = await screen.findByRole('button', {
      name: /queda de energia/i,
    });
    fireEvent.click(blackoutCard);

    // Blackout fault starts at minute 45; entering 0.5 hours (30 min) must block submit
    const hoursInput = screen.getByLabelText(/tempo total da simulação/i);
    fireEvent.change(hoursInput, { target: { value: '0.5' } });

    const startButton = screen.getByRole('button', {
      name: /iniciar simulação/i,
    });
    fireEvent.click(startButton);

    expect(
      await screen.findByText(/antes do término da simulação/i)
    ).toBeInTheDocument();
    expect(capturedCreateBody).toBeNull();
  });
});
