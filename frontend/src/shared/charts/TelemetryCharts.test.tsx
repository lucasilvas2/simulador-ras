import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type uPlot from 'uplot';
import type { RunEvent, TelemetryPoint } from '../api/types';
import { TelemetryCharts } from './TelemetryCharts';

interface CapturedUPlotInstance {
  opts: uPlot.Options;
  data: uPlot.AlignedData;
  setData: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

const uplotInstances: CapturedUPlotInstance[] = [];

vi.mock('uplot', () => {
  const MockUPlot = vi.fn().mockImplementation(
    (opts: uPlot.Options, data: uPlot.AlignedData) => {
      const instance: CapturedUPlotInstance = {
        opts,
        data,
        setData: vi.fn((nextData: uPlot.AlignedData) => {
          instance.data = nextData;
        }),
        setSize: vi.fn(),
        destroy: vi.fn(),
      };
      uplotInstances.push(instance);
      return instance;
    }
  );
  (MockUPlot as unknown as { sync: ReturnType<typeof vi.fn> }).sync = vi.fn();
  return { default: MockUPlot };
});

function runDrawHooks(opts: uPlot.Options, totalSpanMax = 100) {
  const fillTextCalls: Array<{ text: string; x: number; y: number }> = [];
  const strokeCalls: Array<{ strokeStyle: string }> = [];
  const valToPosXCalls: number[] = [];

  let currentStroke = '';
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(() => {
      strokeCalls.push({ strokeStyle: currentStroke });
    }),
    setLineDash: vi.fn(),
    fillText: vi.fn((text: string, x: number, y: number) => {
      fillTextCalls.push({ text, x, y });
    }),
    fillStyle: '',
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v: string) {
      currentStroke = v;
    },
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
  } as unknown as CanvasRenderingContext2D;

  const root = document.createElement('div');
  const over = document.createElement('div');
  root.appendChild(over);

  const mockU = {
    root,
    over,
    ctx,
    bbox: { left: 40, top: 10, width: 400, height: 200 },
    valToPos: vi.fn((val: number, scaleKey: string) => {
      if (scaleKey === 'x') {
        valToPosXCalls.push(val);
        return 40 + (val / Math.max(1, totalSpanMax)) * 400;
      }
      return 10 + (200 - (val / 10) * 200);
    }),
  } as unknown as uPlot;

  for (const plugin of opts.plugins ?? []) {
    const draw = plugin.hooks?.draw;
    if (Array.isArray(draw)) {
      for (const fn of draw) fn?.(mockU);
    } else {
      draw?.(mockU);
    }
  }

  return { ctx, fillTextCalls, strokeCalls, valToPosXCalls };
}

const pts: TelemetryPoint[] = [
  {
    runId: 'r1',
    simulatedMinute: 60,
    odMgL: 6.2,
    odSatPct: 80,
    tempC: 28,
    ph: 7.2,
    tanMgL: 0.4,
    nh3MgL: 0.01,
    no2MgL: 0.05,
    co2MgL: 5,
    alkalinityMgLCaCO3: 80,
    livingFishCount: 2000,
    avgWeightGrams: 500,
    biomassKg: 1000,
    survivalPct: 100,
    fcr: 1.2,
    cumulativeFeedKg: 10,
  },
];

describe('TelemetryCharts', () => {
  beforeEach(() => {
    uplotInstances.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      {} as CanvasRenderingContext2D
    );
  });

  it('renders charts with compact height and eventMarkers without crashing', () => {
    const { container } = render(
      <TelemetryCharts
        points={pts}
        compact={true}
        eventMarkers={[
          {
            minute: 60,
            label: '01h00 · Superalimentação',
            kind: 'OVERFEEDING',
          },
        ]}
      />
    );
    expect(screen.getByText('Oxigênio Dissolvido (mg/L)')).toBeInTheDocument();
    expect(
      screen.getByText('Biomassa Viva (kg) e Mortalidade')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Amônia (mg/L) e Temperatura (°C)')
    ).toBeInTheDocument();
    expect(container.querySelectorAll('.h-44')).toHaveLength(3);
    expect(uplotInstances).toHaveLength(3);
  });

  it('renders skeleton chart cards preserving layout height when points are empty', () => {
    render(<TelemetryCharts points={[]} compact={true} />);
    expect(
      screen.getByLabelText('Carregando gráficos de telemetria')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Conectando ao stream e aguardando primeiros pontos/i)
    ).toBeInTheDocument();
    expect(uplotInstances).toHaveLength(0);
  });

  it('renders MEAL_FEED and MEAL_FEED_HYPOXIA markers as dashed vertical lines without fault bands', () => {
    const spanPoints: TelemetryPoint[] = [
      { ...pts[0], simulatedMinute: 0 },
      { ...pts[0], simulatedMinute: 1440 },
    ];
    render(
      <TelemetryCharts
        points={spanPoints}
        visibleCharts={['biomass']}
        faultWindows={[]}
        eventMarkers={[
          {
            minute: 420,
            label: '🍽️ 07h00',
            kind: 'MEAL_FEED',
          },
          {
            minute: 660,
            label: '🍽️ 11h00',
            kind: 'MEAL_FEED_HYPOXIA',
          },
        ]}
      />
    );

    expect(uplotInstances).toHaveLength(1);
    const { ctx, fillTextCalls, strokeCalls, valToPosXCalls } = runDrawHooks(
      uplotInstances[0].opts,
      1440
    );

    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(valToPosXCalls).toEqual([420, 660]);
    expect(ctx.setLineDash).toHaveBeenCalledWith([4, 3]);
    expect(strokeCalls[0].strokeStyle).toBe('#0284c7');
    expect(strokeCalls[1].strokeStyle).toBe('#b45309');
    expect(fillTextCalls.map((c) => c.text)).toEqual(['🍽️ 07h00', '🍽️ 11h00']);
  });

  it('keeps OD line stroke in var(--brand-primary) instead of red even when odMgL drops below 3.0', () => {
    render(
      <TelemetryCharts
        points={[{ ...pts[0], odMgL: 1.8 }]}
        visibleCharts={['od']}
      />
    );

    expect(uplotInstances).toHaveLength(1);
    const odSeries = uplotInstances[0].opts.series[1];
    expect(odSeries.label).toBe('OD (mg/L)');
    expect(odSeries.stroke).toBe('var(--brand-primary)');

    const { fillTextCalls, ctx } = runDrawHooks(uplotInstances[0].opts, 60);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(fillTextCalls.map((c) => c.text)).toContain('Limiar Ideal (5,0 mg/L)');
    expect(fillTextCalls.map((c) => c.text)).toContain('Limiar Crítico (3,0 mg/L)');
  });

  it('compacts older faultWindows to ⚡ icon while keeping full label on the latest wide window', () => {
    const spanPoints: TelemetryPoint[] = [
      { ...pts[0], simulatedMinute: 0 },
      { ...pts[0], simulatedMinute: 100 },
    ];
    render(
      <TelemetryCharts
        points={spanPoints}
        visibleCharts={['biomass']}
        faultWindows={[
          { startMinute: 10, endMinute: 25, label: '⚡ Queda de Energia' },
          { startMinute: 50, endMinute: 70, label: '⚡ Queda de Energia' },
        ]}
      />
    );

    const { fillTextCalls } = runDrawHooks(uplotInstances[0].opts, 100);
    expect(fillTextCalls.map((c) => c.text)).toEqual([
      '⚡',
      '⚡ Queda de Energia',
    ]);
  });

  it('compacts crowded MEAL_FEED markers to 🍽️ and expands when zoomed in and resets with Ver tudo', () => {
    const manyPoints: TelemetryPoint[] = Array.from({ length: 40 }, (_, i) => ({
      ...pts[0],
      simulatedMinute: i * 60,
    }));
    const manyMeals = [420, 660, 900, 1140, 1860, 2100].map((m) => ({
      minute: m,
      label: `🍽️ ${Math.floor(m / 60).toString().padStart(2, '0')}h00`,
      kind: 'MEAL_FEED',
    }));

    render(
      <TelemetryCharts
        points={manyPoints}
        visibleCharts={['od']}
        eventMarkers={manyMeals}
      />
    );

    expect(screen.getByText(/Visão completa/i)).toBeInTheDocument();
    const initialDraw = runDrawHooks(uplotInstances[0].opts, 2340);
    expect(initialDraw.fillTextCalls.some((c) => c.text === '🍽️')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Aumentar zoom/i }));
    expect(screen.getByText(/Intervalo:/i)).toBeInTheDocument();
    expect(
      screen.getByRole('slider', { name: /Navegar na linha do tempo/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Aumentar zoom/i }));
    const latest = uplotInstances[uplotInstances.length - 1];
    const zoomedDraw = runDrawHooks(latest.opts, 2340);
    expect(
      zoomedDraw.fillTextCalls.some((c) => c.text === '🍽️ 35h00')
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Ver tudo/i }));
    expect(screen.getByText(/Visão completa/i)).toBeInTheDocument();
  });

  it('preserves eventMarkers and faultWindows minutes when downsampling >720 points', () => {
    const longRunPoints: TelemetryPoint[] = Array.from(
      { length: 1500 },
      (_, i) => ({
        ...pts[0],
        simulatedMinute: i,
      })
    );

    render(
      <TelemetryCharts
        points={longRunPoints}
        visibleCharts={['od']}
        faultWindows={[
          { startMinute: 422, endMinute: 432, label: '⚡ Queda de Energia' },
        ]}
        eventMarkers={[
          { minute: 661, label: '🍽️ 11h01', kind: 'MEAL_FEED' },
        ]}
      />
    );

    const minutes = Array.from(uplotInstances[0].data[0]);
    expect(minutes).toContain(422);
    expect(minutes).toContain(432);
    expect(minutes).toContain(661);
  });

  it('derives faultWindows and eventMarkers automatically when events prop is provided', () => {
    const spanPoints: TelemetryPoint[] = [
      { ...pts[0], simulatedMinute: 0 },
      { ...pts[0], simulatedMinute: 120 },
    ];
    const events: RunEvent[] = [
      {
        id: 'e1',
        eventId: 'ev1',
        runId: 'r1',
        simulatedMinute: 30,
        kind: 'AERATION_OFF',
        action: 'AERATION_OFF',
        status: 'APPLIED',
        targetEventId: null,
        details: { durationMinutes: 20 },
        reason: null,
        occurredAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'e2',
        eventId: 'ev2',
        runId: 'r1',
        simulatedMinute: 90,
        kind: 'MEAL_FEED',
        action: 'MEAL_FEED',
        status: 'APPLIED',
        targetEventId: null,
        details: {},
        reason: null,
        occurredAt: '2026-01-01T00:00:00Z',
      },
    ];

    render(
      <TelemetryCharts
        points={spanPoints}
        visibleCharts={['biomass']}
        events={events}
        currentMinute={120}
      />
    );

    const { fillTextCalls, valToPosXCalls } = runDrawHooks(
      uplotInstances[0].opts,
      120
    );
    expect(fillTextCalls.map((c) => c.text)).toContain('⚡ Queda de Energia');
    expect(fillTextCalls.map((c) => c.text)).toContain('🍽️ 01h30');
    expect(valToPosXCalls).toContain(30);
    expect(valToPosXCalls).toContain(90);
  });

  it('toggles markers and faultWindows visibility when allowToggleMarkers is true', () => {
    const spanPoints: TelemetryPoint[] = [
      { ...pts[0], simulatedMinute: 0 },
      { ...pts[0], simulatedMinute: 120 },
    ];
    const events: RunEvent[] = [
      {
        id: 'e1',
        eventId: 'ev1',
        runId: 'r1',
        simulatedMinute: 30,
        kind: 'AERATION_OFF',
        action: 'AERATION_OFF',
        status: 'APPLIED',
        targetEventId: null,
        details: { durationMinutes: 20 },
        reason: null,
        occurredAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'e2',
        eventId: 'ev2',
        runId: 'r1',
        simulatedMinute: 90,
        kind: 'MEAL_FEED',
        action: 'MEAL_FEED',
        status: 'APPLIED',
        targetEventId: null,
        details: {},
        reason: null,
        occurredAt: '2026-01-01T00:00:00Z',
      },
    ];

    render(
      <TelemetryCharts
        points={spanPoints}
        visibleCharts={['biomass']}
        events={events}
        currentMinute={120}
        allowToggleMarkers
      />
    );

    const toggleBtn = screen.getByRole('button', { name: /Marcadores/i });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    const firstDraw = runDrawHooks(
      uplotInstances[uplotInstances.length - 1].opts,
      120
    );
    expect(firstDraw.fillTextCalls.map((c) => c.text)).toContain(
      '⚡ Queda de Energia'
    );
    expect(firstDraw.fillTextCalls.map((c) => c.text)).toContain('🍽️ 01h30');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    const hiddenDraw = runDrawHooks(
      uplotInstances[uplotInstances.length - 1].opts,
      120
    );
    expect(hiddenDraw.fillTextCalls).toHaveLength(0);

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    const restoredDraw = runDrawHooks(
      uplotInstances[uplotInstances.length - 1].opts,
      120
    );
    expect(restoredDraw.fillTextCalls.map((c) => c.text)).toContain(
      '⚡ Queda de Energia'
    );
    expect(restoredDraw.fillTextCalls.map((c) => c.text)).toContain('🍽️ 01h30');
  });
});
