import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import * as streamHook from '../hooks/useRunStream';
import { LiveRunPage } from './LiveRunPage';

describe('LiveRunPage V2 cockpit', () => {
  it('renders tank schematic, action timeline, analog KPIs and intervention panel', () => {
    vi.spyOn(streamHook, 'useRunStream').mockReturnValue({
      snapshot: {
        run: {
          id: 'run-1',
          presetId: null,
          tankId: 't1',
          status: 'RUNNING',
          speedMultiplier: 2,
          totalSimulatedMinutes: 720,
          summaryMetrics: null,
          failureReason: null,
          createdAt: '2026-12-29T12:00:00Z',
          startedAt: '2026-12-29T12:00:00Z',
          finishedAt: null,
        },
        tank: {
          id: 't1',
          name: 'Tanque 01',
          volumeM3: 50,
          totalSystemVolumeM3: 60,
          maxDensityKgM3: 40,
          aerationCapacity: 100,
          recirculationFlowM3h: 12,
          freshWaterFlowM3h: 1,
        },
        config: {
          batch: {
            fishCount: 2000,
            initialAvgWeightGrams: 500,
            waterTempCelsius: 28,
            ph: 7.2,
            alkalinityMgLCaCO3: 80,
            dailyFeedRatePercent: 3,
            feedMealsPerDay: 4,
            proteinPercent: 32,
          },
          durationSimulatedMinutes: 720,
          initialSpeedMultiplier: 2,
          scheduledFaults: [
            {
              faultEventId: 'f-1',
              type: 'AERATION_OFF',
              startMinute: 180,
              durationMinutes: 45,
            },
          ],
        },
        telemetryPoints: [],
        events: [],
        alerts: [],
        summaryMetrics: null,
      },
      points: [],
      events: [],
      alerts: [],
      status: 'RUNNING',
      speedMultiplier: 2,
      isReconnecting: false,
      error: null,
      applyControlUpdate: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/runs/run-1/ao-vivo']}>
        <Routes>
          <Route path="/runs/:runId/ao-vivo" element={<LiveRunPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Estado Físico do Tanque')).toBeInTheDocument();
    expect(screen.getByText('Linha do Tempo de Ações')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancelar/i })).toBeInTheDocument();
  });
});
