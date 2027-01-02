import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunSnapshotResponse, TelemetryPoint } from '../../../shared/api/types';
import * as streamHook from '../hooks/useRunStream';
import { LiveRunPage } from './LiveRunPage';

const renderCounts = {
  intervention: 0,
  timeline: 0,
};

vi.mock('../components/InterventionPanel', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../components/InterventionPanel')>();
  return {
    ...actual,
    InterventionPanel: (
      props: Parameters<typeof actual.InterventionPanel>[0]
    ) => {
      renderCounts.intervention += 1;
      return <actual.InterventionPanel {...props} />;
    },
  };
});

vi.mock('../components/ActionTimelineCard', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../components/ActionTimelineCard')>();
  return {
    ...actual,
    ActionTimelineCard: (
      props: Parameters<typeof actual.ActionTimelineCard>[0]
    ) => {
      renderCounts.timeline += 1;
      return <actual.ActionTimelineCard {...props} />;
    },
  };
});

class MockEventSource {
  static instances: MockEventSource[] = [];
  readonly listeners = new Map<string, Array<(event: MessageEvent) => void>>();
  onerror: ((ev: Event) => void) | null = null;
  onopen: ((ev: Event) => void) | null = null;
  close = vi.fn();

  constructor() {
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  emit(type: string, data: unknown) {
    const event = new MessageEvent(type, { data: JSON.stringify(data) });
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function makeTelemetryPoint(simulatedMinute: number): TelemetryPoint {
  return {
    runId: 'run-3',
    simulatedMinute,
    odMgL: 6.2,
    odSatPct: 80,
    tempC: 28,
    ph: 7.2,
    tanMgL: 0.4,
    nh3MgL: 0.01,
    no2MgL: 0.05,
    co2MgL: 6,
    alkalinityMgLCaCO3: 80,
    livingFishCount: 2000,
    avgWeightGrams: 500,
    biomassKg: 1000,
    survivalPct: 100,
    fcr: 1.2,
    cumulativeFeedKg: 0,
  };
}

describe('LiveRunPage V2 cockpit', () => {
  beforeEach(() => {
    renderCounts.intervention = 0;
    renderCounts.timeline = 0;
    MockEventSource.instances = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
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
      points: [
        {
          runId: 'run-2',
          simulatedMinute: 60,
          odMgL: 6.2,
          odSatPct: 80,
          tempC: 28,
          ph: 7.2,
          tanMgL: 0.4,
          nh3MgL: 0.01,
          no2MgL: 0.05,
          co2MgL: 6,
          alkalinityMgLCaCO3: 80,
          livingFishCount: 2000,
          avgWeightGrams: 500,
          biomassKg: 1000,
          survivalPct: 100,
          fcr: 1.2,
          cumulativeFeedKg: 0,
        },
      ],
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
    expect(screen.getAllByRole('button', { name: /cancelar/i })).toHaveLength(2);
  });

  it('renders Trato 4×/dia in TankSchematicCard and next scheduled meal in ActionTimelineCard from snapshot.config.batch', () => {
    vi.spyOn(streamHook, 'useRunStream').mockReturnValue({
      snapshot: {
        run: {
          id: 'run-2',
          presetId: null,
          tankId: 't1',
          status: 'RUNNING',
          speedMultiplier: 2,
          totalSimulatedMinutes: 1440,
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
          durationSimulatedMinutes: 1440,
          initialSpeedMultiplier: 2,
          scheduledFaults: [],
        },
        telemetryPoints: [],
        events: [],
        alerts: [],
        summaryMetrics: null,
      },
      points: [
        {
          runId: 'run-2',
          simulatedMinute: 60,
          odMgL: 6.2,
          odSatPct: 80,
          tempC: 28,
          ph: 7.2,
          tanMgL: 0.4,
          nh3MgL: 0.01,
          no2MgL: 0.05,
          co2MgL: 6,
          alkalinityMgLCaCO3: 80,
          livingFishCount: 2000,
          avgWeightGrams: 500,
          biomassKg: 1000,
          survivalPct: 100,
          fcr: 1.2,
          cumulativeFeedKg: 0,
        },
      ],
      events: [],
      alerts: [],
      status: 'RUNNING',
      speedMultiplier: 2,
      isReconnecting: false,
      error: null,
      applyControlUpdate: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/runs/run-2/ao-vivo']}>
        <Routes>
          <Route path="/runs/:runId/ao-vivo" element={<LiveRunPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Trato 4×/dia')).toBeInTheDocument();
    expect(screen.getByText(/Próx\. Trato \(1\/4\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/07h00 · \+ 3 tratos hoje: 11h00, 15h00, 19h00/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancelar/i })).toBeInTheDocument();
  });

  it('does not re-render InterventionPanel or ActionTimelineCard on intermediate telemetry ticks, but updates ActionTimelineCard on boundary crossing', async () => {
    vi.stubGlobal('EventSource', MockEventSource);
    const snapshot: RunSnapshotResponse = {
      run: {
        id: 'run-3',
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
          feedMealsPerDay: 2,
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
      telemetryPoints: [makeTelemetryPoint(60)],
      events: [],
      alerts: [],
      summaryMetrics: null,
    };
    vi.spyOn(runsApi, 'getSnapshot').mockResolvedValue(snapshot);

    render(
      <MemoryRouter initialEntries={['/runs/run-3/ao-vivo']}>
        <Routes>
          <Route path="/runs/:runId/ao-vivo" element={<LiveRunPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Ao vivo · 01h00/)).toBeInTheDocument();
      expect(MockEventSource.instances).toHaveLength(1);
    });

    const interventionAfterHydration = renderCounts.intervention;
    const timelineAfterHydration = renderCounts.timeline;

    act(() => {
      MockEventSource.instances[0].emit('telemetry', {
        runId: 'run-3',
        speedMultiplier: 2,
        points: [makeTelemetryPoint(65)],
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Ao vivo · 01h05/)).toBeInTheDocument();
    });

    expect(renderCounts.intervention).toBe(interventionAfterHydration);
    expect(renderCounts.timeline).toBe(timelineAfterHydration);

    act(() => {
      MockEventSource.instances[0].emit('telemetry', {
        runId: 'run-3',
        speedMultiplier: 2,
        points: [makeTelemetryPoint(180)],
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Disparando no motor...')).toBeInTheDocument();
    });

    expect(renderCounts.intervention).toBe(interventionAfterHydration);
    expect(renderCounts.timeline).toBeGreaterThan(timelineAfterHydration);
  });
});
