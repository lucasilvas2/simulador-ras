import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RunEvent, TelemetryPoint } from '../api/types';
import { TelemetryCharts } from './TelemetryCharts';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  LineChart: ({
    data,
    children,
  }: {
    data?: Array<{ simulatedMinute: number }>;
    children?: ReactNode;
  }) => (
    <div
      data-testid="line-chart"
      data-minutes={data ? data.map((d) => d.simulatedMinute).join(',') : ''}
    >
      {children}
    </div>
  ),
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Legend: () => null,
  Line: ({ dataKey, stroke }: { dataKey?: string; stroke?: string }) => (
    <div
      data-testid="chart-line"
      data-key={dataKey ?? ''}
      data-stroke={stroke ?? ''}
    />
  ),
  ReferenceArea: ({
    label,
  }: {
    label?: string | { value?: string };
  }) => {
    const resolvedLabel =
      typeof label === 'string'
        ? label
        : typeof label === 'object' && label !== null
          ? (label.value ?? '')
          : '';
    return <div data-testid="reference-area" data-label={resolvedLabel} />;
  },
  ReferenceLine: ({
    x,
    stroke,
    strokeDasharray,
    label,
  }: {
    x?: number | string;
    stroke?: string;
    strokeDasharray?: string;
    label?: { value?: string };
  }) => (
    <div
      data-testid="reference-line"
      data-x={String(x ?? '')}
      data-stroke={stroke ?? ''}
      data-dasharray={strokeDasharray ?? ''}
      data-label={typeof label === 'object' && label !== null ? (label.value ?? '') : ''}
    />
  ),
}));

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
    expect(container.querySelectorAll('.h-44')).toHaveLength(3);
  });

  it('renders skeleton chart cards preserving layout height when points are empty', () => {
    render(<TelemetryCharts points={[]} compact={true} />);
    expect(
      screen.getByLabelText('Carregando gráficos de telemetria')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Conectando ao stream e aguardando primeiros pontos/i)
    ).toBeInTheDocument();
  });

  it('renders MEAL_FEED and MEAL_FEED_HYPOXIA markers as ReferenceLine without extra ReferenceArea bands', () => {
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

    expect(screen.queryAllByTestId('reference-area')).toHaveLength(0);

    const lines = screen.getAllByTestId('reference-line');
    expect(lines).toHaveLength(2);

    expect(lines[0]).toHaveAttribute('data-x', '420');
    expect(lines[0]).toHaveAttribute('data-stroke', '#0284c7');
    expect(lines[0]).toHaveAttribute('data-dasharray', '4 3');
    expect(lines[0]).toHaveAttribute('data-label', '🍽️ 07h00');

    expect(lines[1]).toHaveAttribute('data-x', '660');
    expect(lines[1]).toHaveAttribute('data-stroke', 'var(--status-warning-fg)');
    expect(lines[1]).toHaveAttribute('data-dasharray', '4 3');
    expect(lines[1]).toHaveAttribute('data-label', '🍽️ 11h00');
  });

  it('keeps OD line stroke in var(--brand-primary) instead of red even when odMgL drops below 3.0', () => {
    render(
      <TelemetryCharts
        points={[{ ...pts[0], odMgL: 1.8 }]}
        visibleCharts={['od']}
      />
    );

    const odLine = screen.getByTestId('chart-line');
    expect(odLine).toHaveAttribute('data-key', 'odMgL');
    expect(odLine).toHaveAttribute('data-stroke', 'var(--brand-primary)');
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

    const areas = screen.getAllByTestId('reference-area');
    expect(areas).toHaveLength(2);
    expect(areas[0]).toHaveAttribute('data-label', '⚡');
    expect(areas[1]).toHaveAttribute('data-label', '⚡ Queda de Energia');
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
    const crowdedLines = screen.getAllByTestId('reference-line');
    expect(crowdedLines[0]).toHaveAttribute('data-label', '🍽️');

    fireEvent.click(screen.getByRole('button', { name: /Aumentar zoom/i }));
    expect(screen.getByText(/Intervalo:/i)).toBeInTheDocument();
    expect(
      screen.getByRole('slider', { name: /Navegar na linha do tempo/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Aumentar zoom/i }));
    const zoomedLines = screen.getAllByTestId('reference-line');
    expect(zoomedLines.some((l) => l.getAttribute('data-label') === '🍽️ 35h00')).toBe(
      true
    );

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

    const chart = screen.getByTestId('line-chart');
    const minutes = (chart.getAttribute('data-minutes') ?? '')
      .split(',')
      .map(Number);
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

    const areas = screen.getAllByTestId('reference-area');
    expect(areas).toHaveLength(1);
    expect(areas[0]).toHaveAttribute('data-label', '⚡ Queda de Energia');

    const lines = screen.getAllByTestId('reference-line');
    expect(lines.some((l) => l.getAttribute('data-x') === '30')).toBe(true);
    expect(
      lines.some(
        (l) =>
          l.getAttribute('data-x') === '90' &&
          l.getAttribute('data-label') === '🍽️ 01h30'
      )
    ).toBe(true);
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
    expect(screen.getAllByTestId('reference-area')).toHaveLength(1);
    expect(screen.getAllByTestId('reference-line').length).toBeGreaterThan(0);

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByTestId('reference-area')).toHaveLength(0);
    expect(screen.queryAllByTestId('reference-line')).toHaveLength(0);

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('reference-area')).toHaveLength(1);
    expect(screen.getAllByTestId('reference-line').length).toBeGreaterThan(0);
  });
});
