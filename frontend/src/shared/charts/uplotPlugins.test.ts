import { describe, expect, it, vi } from 'vitest';
import type uPlot from 'uplot';
import type { TelemetryEventMarker } from './telemetryMarkers';
import {
  createRasOverlayPlugin,
  createTooltipPlugin,
  resolveMealMarkerCrowding,
} from './uplotPlugins';

function createMockContext(): CanvasRenderingContext2D {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
  } as unknown as CanvasRenderingContext2D;
}

function createMockUPlot(ctx: CanvasRenderingContext2D): uPlot {
  const root = document.createElement('div');
  const over = document.createElement('div');
  root.appendChild(over);

  return {
    root,
    over,
    ctx,
    bbox: { left: 40, top: 10, width: 400, height: 200 },
    scales: {
      x: { min: 0, max: 100 },
      y: { min: 0, max: 10 },
    },
    series: [
      { label: 'Tempo' },
      { label: 'OD (mg/L)', stroke: '#0f766e' },
    ],
    data: [
      [0, 30, 60, 90],
      [7.5, 6.2, 2.8, 5.1],
    ],
    cursor: {
      idx: 1,
      left: 120,
      top: 80,
    },
    valToPos: vi.fn((val: number, scaleKey: string, canvasPixels?: boolean) => {
      if (scaleKey === 'x') {
        const base = (val / 100) * 400;
        return canvasPixels ? 40 + base : base;
      }
      const base = 200 - (val / 10) * 200;
      return canvasPixels ? 10 + base : base;
    }),
  } as unknown as uPlot;
}

describe('resolveMealMarkerCrowding', () => {
  it('preserves full labels when there are at most 4 meals and gaps are >= 12% of total span', () => {
    const markers: TelemetryEventMarker[] = [
      { minute: 100, label: '🍽️ 01h40', kind: 'MEAL_FEED' },
      { minute: 300, label: '🍽️ 05h00', kind: 'MEAL_FEED' },
      { minute: 600, label: '🍽️ 10h00', kind: 'MEAL_FEED_HYPOXIA' },
    ];

    const resolved = resolveMealMarkerCrowding(markers, 1000);

    expect(resolved).toEqual([
      { ...markers[0], displayLabel: '🍽️ 01h40', isCrowded: false },
      { ...markers[1], displayLabel: '🍽️ 05h00', isCrowded: false },
      { ...markers[2], displayLabel: '🍽️ 10h00', isCrowded: false },
    ]);
  });

  it('collapses all meal labels to 🍽️ when there are more than 4 meal markers', () => {
    const markers: TelemetryEventMarker[] = [
      { minute: 100, label: '🍽️ 01h40', kind: 'MEAL_FEED' },
      { minute: 300, label: '🍽️ 05h00', kind: 'MEAL_FEED' },
      { minute: 500, label: '🍽️ 08h20', kind: 'MEAL_FEED' },
      { minute: 700, label: '🍽️ 11h40', kind: 'MEAL_FEED' },
      { minute: 900, label: '🍽️ 15h00', kind: 'MEAL_FEED' },
      { minute: 400, label: '06h40 · Aeração desligada', kind: 'AERATION_OFF' },
    ];

    const resolved = resolveMealMarkerCrowding(markers, 1000);

    expect(resolved.slice(0, 5).every((m) => m.displayLabel === '🍽️' && m.isCrowded)).toBe(true);
    expect(resolved[5].displayLabel).toBe('06h40 · Aeração desligada');
    expect(resolved[5].isCrowded).toBe(false);
  });

  it('collapses only meal markers whose adjacent gap is smaller than 12% of total span', () => {
    const markers: TelemetryEventMarker[] = [
      { minute: 100, label: '🍽️ 01h40', kind: 'MEAL_FEED' },
      { minute: 180, label: '🍽️ 03h00', kind: 'MEAL_FEED' },
      { minute: 600, label: '🍽️ 10h00', kind: 'MEAL_FEED' },
    ];

    const resolved = resolveMealMarkerCrowding(markers, 1000);

    expect(resolved[0].displayLabel).toBe('🍽️');
    expect(resolved[0].isCrowded).toBe(true);
    expect(resolved[1].displayLabel).toBe('🍽️');
    expect(resolved[1].isCrowded).toBe(true);
    expect(resolved[2].displayLabel).toBe('🍽️ 10h00');
    expect(resolved[2].isCrowded).toBe(false);
  });
});

describe('createRasOverlayPlugin', () => {
  it('draws OD critical band, ideal/critical threshold lines, fault windows, and event markers', () => {
    const ctx = createMockContext();
    const u = createMockUPlot(ctx);

    const plugin = createRasOverlayPlugin({
      showOdBands: true,
      faultWindows: [{ startMinute: 20, endMinute: 50, label: '⚡ Queda de Energia' }],
      eventMarkers: [
        { minute: 30, label: '🍽️ 00h30', kind: 'MEAL_FEED' },
        { minute: 70, label: '01h10 · Aeração desligada', kind: 'AERATION_OFF' },
      ],
      totalSpanMinutes: 100,
    });

    const drawHook = Array.isArray(plugin.hooks.draw)
      ? plugin.hooks.draw[0]
      : plugin.hooks.draw;
    expect(drawHook).toBeTypeOf('function');

    drawHook?.(u);

    const textCalls = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map(
      (call) => call[0]
    );
    expect(textCalls).toContain('Limiar Ideal (5,0 mg/L)');
    expect(textCalls).toContain('Limiar Crítico (3,0 mg/L)');
    expect(textCalls).toContain('⚡ Queda de Energia');
    expect(textCalls).toContain('🍽️ 00h30');
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
  });

  it('skips OD bands and thresholds when showOdBands is false', () => {
    const ctx = createMockContext();
    const u = createMockUPlot(ctx);

    const plugin = createRasOverlayPlugin({
      showOdBands: false,
      faultWindows: [],
      eventMarkers: [],
      totalSpanMinutes: 100,
    });

    const drawHook = Array.isArray(plugin.hooks.draw)
      ? plugin.hooks.draw[0]
      : plugin.hooks.draw;
    drawHook?.(u);

    const textCalls = (ctx.fillText as ReturnType<typeof vi.fn>).mock.calls.map(
      (call) => call[0]
    );
    expect(textCalls).not.toContain('Limiar Ideal (5,0 mg/L)');
    expect(textCalls).not.toContain('Limiar Crítico (3,0 mg/L)');
  });
});

describe('createTooltipPlugin', () => {
  it('formats simulated time as HHhMM and values in pt-BR with 3 decimals for nh3MgL', () => {
    const ctx = createMockContext();
    const u = createMockUPlot(ctx);
    Object.assign(u, {
      series: [
        { label: 'Tempo' },
        { label: 'Temperatura (°C)', stroke: '#0f766e' },
        { label: 'NH₃ (mg/L)', stroke: '#b45309' },
      ],
      data: [
        [0, 75],
        [28.5, 29.125],
        [0.01, 0.0456],
      ],
    });

    const plugin = createTooltipPlugin({
      seriesKeys: ['tempC', 'nh3MgL'],
    });

    const initHook = Array.isArray(plugin.hooks.init)
      ? plugin.hooks.init[0]
      : plugin.hooks.init;
    const setCursorHook = Array.isArray(plugin.hooks.setCursor)
      ? plugin.hooks.setCursor[0]
      : plugin.hooks.setCursor;
    const destroyHook = Array.isArray(plugin.hooks.destroy)
      ? plugin.hooks.destroy[0]
      : plugin.hooks.destroy;

    initHook?.(u, { width: 400, height: 200, series: u.series }, u.data);
    setCursorHook?.(u);

    const tooltipEl = u.over.querySelector('[data-testid="uplot-tooltip"]') as HTMLElement | null;
    expect(tooltipEl).not.toBeNull();
    expect(tooltipEl?.style.display).not.toBe('none');
    expect(tooltipEl?.textContent).toContain('01h15');
    expect(tooltipEl?.textContent).toContain('29,13');
    expect(tooltipEl?.textContent).toContain('0,046');

    u.cursor.idx = null;
    setCursorHook?.(u);
    expect(tooltipEl?.style.display).toBe('none');

    destroyHook?.(u);
    expect(u.over.querySelector('[data-testid="uplot-tooltip"]')).toBeNull();
  });
});
