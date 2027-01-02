import { memo, useEffect, useMemo, useState } from 'react';
import type uPlot from 'uplot';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { RunEvent, TelemetryPoint } from '../api/types';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import {
  deriveEventMarkers,
  deriveFaultWindows,
  type FaultWindow,
  type TelemetryEventMarker,
} from './telemetryMarkers';
import { UPlotChart } from './UPlotChart';
import {
  createRasOverlayPlugin,
  createTooltipPlugin,
  formatHourTick,
} from './uplotPlugins';

export type { FaultWindow, TelemetryEventMarker };

export type TelemetryChartKey = 'od' | 'biomass' | 'ammonia';

export interface TelemetryChartsProps {
  points: TelemetryPoint[];
  syncId?: string;
  faultWindows?: FaultWindow[];
  eventMarkers?: TelemetryEventMarker[];
  events?: RunEvent[];
  currentMinute?: number;
  allowToggleMarkers?: boolean;
  visibleCharts?: TelemetryChartKey[];
  compact?: boolean;
}

interface ChartPoint extends TelemetryPoint {
  mortalityPct: number;
}

interface OverlayConfigState {
  faultWindows: FaultWindow[];
  eventMarkers: TelemetryEventMarker[];
  totalSpanMinutes: number;
}

function createOverlayConfigHolder(initial: OverlayConfigState) {
  let current = initial;
  return {
    get: () => current,
    set: (next: OverlayConfigState) => {
      current = next;
    },
  };
}

const MAX_VISIBLE_CHART_POINTS = 360;

function TelemetryChartsSkeleton({ compact }: { compact: boolean }) {
  const chartHeightClass = compact ? 'h-44' : 'h-56';

  return (
    <div
      className={compact ? 'space-y-3' : 'space-y-4'}
      aria-busy="true"
      aria-label="Carregando gráficos de telemetria"
    >
      {(
        [
          'Oxigênio Dissolvido (mg/L)',
          'Biomassa Viva (kg) e Mortalidade',
          'Amônia (mg/L) e Temperatura (°C)',
        ] as const
      ).map((title, idx) => (
        <Card
          key={title}
          className={
            compact && idx === 0
              ? 'flex flex-col space-y-2 lg:h-[296px]'
              : 'space-y-3'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
            <span className="font-mono text-xs text-text-muted">
              {idx === 0
                ? 'Conectando ao stream e aguardando primeiros pontos...'
                : 'Aguardando telemetria...'}
            </span>
          </div>
          <div
            className={`${chartHeightClass} ${compact && idx === 0 ? 'min-h-0 flex-1' : ''} ras-skeleton relative w-full overflow-hidden rounded-lg border border-border-default/50`}
          >
            <svg
              aria-hidden={true}
              viewBox="0 0 400 100"
              preserveAspectRatio="none"
              className="h-full w-full opacity-35"
            >
              <line
                x1="0"
                y1="35"
                x2="400"
                y2="35"
                stroke="var(--brand-primary)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <line
                x1="0"
                y1="70"
                x2="400"
                y2="70"
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <path
                d="M0 52 Q 100 44, 200 50 T 400 46"
                fill="none"
                stroke="var(--brand-primary)"
                strokeWidth="1.5"
              />
            </svg>
          </div>
        </Card>
      ))}
    </div>
  );
}

function TelemetryChartsContent({
  points,
  syncId = 'ras-live',
  faultWindows,
  eventMarkers,
  events,
  currentMinute,
  allowToggleMarkers = false,
  visibleCharts = ['od', 'biomass', 'ammonia'],
  compact = false,
}: TelemetryChartsProps) {
  const chartHeightClass = compact ? 'h-44' : 'h-56';
  const chartHeightPx = compact ? 176 : 224;
  const [windowRange, setWindowRange] = useState<[number, number] | null>(null);
  const [showMarkers, setShowMarkers] = useState(true);

  const lastPointMinute =
    points.length > 0 ? points[points.length - 1].simulatedMinute : 0;

  const resolvedFaultWindows = useMemo(
    () =>
      faultWindows ??
      (events
        ? deriveFaultWindows(events, currentMinute ?? lastPointMinute)
        : []),
    [faultWindows, events, currentMinute, lastPointMinute]
  );

  const resolvedEventMarkers = useMemo(
    () => eventMarkers ?? (events ? deriveEventMarkers(events) : []),
    [eventMarkers, events]
  );

  const totalLen = points.length;
  const startIdx = windowRange
    ? Math.max(0, Math.min(windowRange[0], Math.max(0, totalLen - 1)))
    : 0;
  const endIdx = windowRange
    ? Math.max(startIdx, Math.min(windowRange[1], Math.max(0, totalLen - 1)))
    : Math.max(0, totalLen - 1);
  const isZoomed =
    windowRange !== null &&
    totalLen > 0 &&
    (startIdx > 0 || endIdx < totalLen - 1);

  const importantMinutes = useMemo(() => {
    const set = new Set<number>();
    for (const m of resolvedEventMarkers) set.add(m.minute);
    for (const w of resolvedFaultWindows) {
      set.add(w.startMinute);
      set.add(w.endMinute);
    }
    return set;
  }, [resolvedEventMarkers, resolvedFaultWindows]);

  const visibleData: ChartPoint[] = useMemo(() => {
    if (totalLen === 0) return [];
    const span = endIdx - startIdx + 1;
    const step =
      span <= MAX_VISIBLE_CHART_POINTS
        ? 1
        : Math.ceil(span / MAX_VISIBLE_CHART_POINTS);
    const sampled: ChartPoint[] = [];
    for (let i = startIdx; i <= endIdx; i++) {
      const pt = points[i];
      if (
        step === 1 ||
        i === startIdx ||
        i === endIdx ||
        (i - startIdx) % step === 0 ||
        importantMinutes.has(pt.simulatedMinute)
      ) {
        sampled.push({
          ...pt,
          mortalityPct: Number(Math.max(0, 100 - pt.survivalPct).toFixed(2)),
        });
      }
    }
    return sampled;
  }, [points, totalLen, startIdx, endIdx, importantMinutes]);

  const firstMinute = visibleData[0]?.simulatedMinute ?? 0;
  const lastMinute = visibleData[visibleData.length - 1]?.simulatedMinute ?? 0;
  const totalSpanMinutes = Math.max(1, lastMinute - firstMinute);

  const visibleFaultWindows = useMemo(
    () =>
      resolvedFaultWindows
        .filter((w) => w.endMinute >= firstMinute && w.startMinute <= lastMinute)
        .map((w) => ({
          ...w,
          startMinute: Math.max(firstMinute, w.startMinute),
          endMinute: Math.min(lastMinute, w.endMinute),
        })),
    [resolvedFaultWindows, firstMinute, lastMinute]
  );

  const visibleEventMarkers = useMemo(
    () =>
      resolvedEventMarkers.filter(
        (m) => m.minute >= firstMinute && m.minute <= lastMinute
      ),
    [resolvedEventMarkers, firstMinute, lastMinute]
  );

  const displayedFaultWindows = useMemo(
    () => (showMarkers ? visibleFaultWindows : []),
    [showMarkers, visibleFaultWindows]
  );

  const displayedEventMarkers = useMemo(
    () => (showMarkers ? visibleEventMarkers : []),
    [showMarkers, visibleEventMarkers]
  );

  const overlayHolder = useMemo(
    () =>
      createOverlayConfigHolder({
        faultWindows: [],
        eventMarkers: [],
        totalSpanMinutes: 1,
      }),
    []
  );

  useEffect(() => {
    overlayHolder.set({
      faultWindows: displayedFaultWindows,
      eventMarkers: displayedEventMarkers,
      totalSpanMinutes,
    });
  }, [overlayHolder, displayedFaultWindows, displayedEventMarkers, totalSpanMinutes]);

  const odData = useMemo<uPlot.AlignedData>(
    () => [
      visibleData.map((p) => p.simulatedMinute),
      visibleData.map((p) => p.odMgL),
    ],
    [visibleData]
  );

  const biomassData = useMemo<uPlot.AlignedData>(
    () => [
      visibleData.map((p) => p.simulatedMinute),
      visibleData.map((p) => p.biomassKg),
      visibleData.map((p) => p.mortalityPct),
    ],
    [visibleData]
  );

  const ammoniaData = useMemo<uPlot.AlignedData>(
    () => [
      visibleData.map((p) => p.simulatedMinute),
      visibleData.map((p) => p.tempC),
      visibleData.map((p) => p.nh3MgL),
    ],
    [visibleData]
  );

  const odSeries = useMemo<uPlot.Series[]>(
    () => [
      {
        label: 'Tempo',
        value: (_u, v) => (v == null ? '-' : formatHourTick(v)),
      },
      {
        label: 'OD (mg/L)',
        stroke: 'var(--brand-primary)',
        width: 2,
        points: { show: false },
      },
    ],
    []
  );

  const biomassSeries = useMemo<uPlot.Series[]>(
    () => [
      {
        label: 'Tempo',
        value: (_u, v) => (v == null ? '-' : formatHourTick(v)),
      },
      {
        label: 'Biomassa (kg)',
        scale: 'biomass',
        stroke: 'var(--brand-primary)',
        width: 2,
        points: { show: false },
      },
      {
        label: 'Mortalidade (%)',
        scale: 'mortality',
        stroke: 'var(--status-critical-fg)',
        width: 2,
        points: { show: false },
      },
    ],
    []
  );

  const ammoniaSeries = useMemo<uPlot.Series[]>(
    () => [
      {
        label: 'Tempo',
        value: (_u, v) => (v == null ? '-' : formatHourTick(v)),
      },
      {
        label: 'Temperatura (°C)',
        scale: 'temp',
        stroke: 'var(--brand-primary)',
        width: 2,
        points: { show: false },
      },
      {
        label: 'NH₃ (mg/L)',
        scale: 'nh3',
        stroke: 'var(--status-warning-fg)',
        width: 2,
        points: { show: false },
      },
    ],
    []
  );

  const odScales = useMemo<uPlot.Scales>(
    () => ({
      x: { time: false },
      y: {
        range: (_u, _min, dataMax) => [
          0,
          Math.max(7, Math.ceil((Number.isFinite(dataMax) ? dataMax : 7) + 1)),
        ],
      },
    }),
    []
  );

  const biomassScales = useMemo<uPlot.Scales>(
    () => ({
      x: { time: false },
      mortality: { range: [0, 100] },
    }),
    []
  );

  const ammoniaScales = useMemo<uPlot.Scales>(
    () => ({
      x: { time: false },
    }),
    []
  );

  const odAxes = useMemo<uPlot.Axis[]>(
    () => [
      {
        scale: 'x',
        values: (_u, splits) => splits.map((v) => formatHourTick(v)),
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { stroke: 'var(--border-default)', dash: [3, 3] },
      },
      {
        scale: 'y',
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { stroke: 'var(--border-default)', dash: [3, 3] },
      },
    ],
    []
  );

  const biomassAxes = useMemo<uPlot.Axis[]>(
    () => [
      {
        scale: 'x',
        values: (_u, splits) => splits.map((v) => formatHourTick(v)),
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { stroke: 'var(--border-default)', dash: [3, 3] },
      },
      {
        scale: 'biomass',
        values: (_u, splits) => splits.map((v) => `${v} kg`),
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { stroke: 'var(--border-default)', dash: [3, 3] },
      },
      {
        scale: 'mortality',
        side: 1,
        values: (_u, splits) => splits.map((v) => `${v}%`),
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { show: false },
      },
    ],
    []
  );

  const ammoniaAxes = useMemo<uPlot.Axis[]>(
    () => [
      {
        scale: 'x',
        values: (_u, splits) => splits.map((v) => formatHourTick(v)),
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { stroke: 'var(--border-default)', dash: [3, 3] },
      },
      {
        scale: 'temp',
        values: (_u, splits) => splits.map((v) => `${v}°C`),
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { stroke: 'var(--border-default)', dash: [3, 3] },
      },
      {
        scale: 'nh3',
        side: 1,
        stroke: 'var(--text-muted)',
        font: '12px sans-serif',
        grid: { show: false },
      },
    ],
    []
  );

  const odPlugins = useMemo<uPlot.Plugin[]>(
    () => [
      createRasOverlayPlugin(() => ({
        showOdBands: true,
        ...overlayHolder.get(),
      })),
      createTooltipPlugin({ seriesKeys: ['odMgL'] }),
    ],
    [overlayHolder]
  );

  const biomassPlugins = useMemo<uPlot.Plugin[]>(
    () => [
      createRasOverlayPlugin(() => ({
        showOdBands: false,
        ...overlayHolder.get(),
      })),
      createTooltipPlugin({ seriesKeys: ['biomassKg', 'mortalityPct'] }),
    ],
    [overlayHolder]
  );

  const ammoniaPlugins = useMemo<uPlot.Plugin[]>(
    () => [
      createRasOverlayPlugin(() => ({
        showOdBands: false,
        ...overlayHolder.get(),
      })),
      createTooltipPlugin({ seriesKeys: ['tempC', 'nh3MgL'] }),
    ],
    [overlayHolder]
  );

  const minZoomSpan = Math.min(10, totalLen);
  const currentSpan = endIdx - startIdx + 1;

  function handleZoomIn() {
    if (totalLen <= minZoomSpan) return;
    const nextSpan = Math.max(minZoomSpan, Math.floor(currentSpan * 0.5));
    const nextStart = Math.max(0, endIdx - nextSpan + 1);
    setWindowRange([nextStart, endIdx]);
  }

  function handleZoomOut() {
    if (!isZoomed) return;
    const nextSpan = Math.min(totalLen, currentSpan * 2);
    if (nextSpan >= totalLen) {
      setWindowRange(null);
      return;
    }
    const center = Math.floor((startIdx + endIdx) / 2);
    const half = Math.floor(nextSpan / 2);
    const nextStart = Math.max(0, Math.min(center - half, totalLen - nextSpan));
    setWindowRange([nextStart, nextStart + nextSpan - 1]);
  }

  function handlePan(direction: -1 | 1) {
    if (!isZoomed) return;
    const step = Math.max(1, Math.floor(currentSpan * 0.25));
    const nextStart = Math.max(
      0,
      Math.min(startIdx + direction * step, totalLen - currentSpan)
    );
    setWindowRange([nextStart, nextStart + currentSpan - 1]);
  }

  function handlePanSlider(nextStart: number) {
    const clampedStart = Math.max(
      0,
      Math.min(nextStart, totalLen - currentSpan)
    );
    setWindowRange([clampedStart, clampedStart + currentSpan - 1]);
  }

  const showOd = visibleCharts.includes('od');
  const showBiomass = visibleCharts.includes('biomass');
  const showAmmonia = visibleCharts.includes('ammonia');
  const hasMarkers =
    resolvedEventMarkers.length > 0 || resolvedFaultWindows.length > 0;
  const showMarkerToggle = allowToggleMarkers && hasMarkers;
  const showControlsBar = totalLen >= 10 || showMarkerToggle;

  return (
    <div className={compact ? 'ras-fade-in space-y-3' : 'ras-fade-in space-y-4'}>
      {showControlsBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-default bg-bg-surface px-3 py-1.5 text-xs">
          <span className="font-mono text-text-secondary">
            {isZoomed
              ? `Intervalo: ${formatHourTick(firstMinute)} – ${formatHourTick(lastMinute)}`
              : `Visão completa (${formatHourTick(firstMinute)} – ${formatHourTick(lastMinute)})`}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {totalLen >= 10 && (
              <>
                {isZoomed && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Mover janela para trás"
                      disabled={startIdx === 0}
                      onClick={() => handlePan(-1)}
                      className="h-7 px-2"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden={true} />
                    </Button>
                    <input
                      type="range"
                      aria-label="Navegar na linha do tempo"
                      min={0}
                      max={Math.max(0, totalLen - currentSpan)}
                      value={startIdx}
                      onChange={(e) => handlePanSlider(Number(e.target.value))}
                      className="h-1.5 w-24 cursor-pointer accent-brand-primary sm:w-32"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Mover janela para frente"
                      disabled={endIdx >= totalLen - 1}
                      onClick={() => handlePan(1)}
                      className="h-7 px-2"
                    >
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden={true} />
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Diminuir zoom"
                      onClick={handleZoomOut}
                      className="h-7 px-2"
                    >
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden={true} />
                    </Button>
                  </>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label="Aumentar zoom"
                  disabled={currentSpan <= minZoomSpan}
                  onClick={handleZoomIn}
                  className="h-7 px-2"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden={true} />
                </Button>

                {isZoomed && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setWindowRange(null)}
                    className="h-7 px-2.5 text-xs"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden={true} />
                    <span>Ver tudo</span>
                  </Button>
                )}
              </>
            )}

            {showMarkerToggle && (
              <Button
                type="button"
                variant={showMarkers ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={showMarkers}
                onClick={() => setShowMarkers((prev) => !prev)}
                className="h-7 px-2.5 text-xs"
              >
                {showMarkers ? (
                  <Eye className="h-3 w-3" aria-hidden={true} />
                ) : (
                  <EyeOff className="h-3 w-3" aria-hidden={true} />
                )}
                <span>Marcadores</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {showOd && (
        <Card className={compact ? 'flex flex-col space-y-2 lg:h-[296px]' : 'space-y-3'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">
              Oxigênio Dissolvido (mg/L)
            </h3>
            <span className="font-mono text-xs text-text-muted">
              Ideal ≥ 5,0 mg/L · Crítico &lt; 3,0 mg/L
            </span>
          </div>
          <div className={`${chartHeightClass} ${compact ? 'min-h-0 flex-1' : ''} w-full`}>
            <UPlotChart
              data={odData}
              series={odSeries}
              axes={odAxes}
              scales={odScales}
              plugins={odPlugins}
              syncId={syncId}
              height={chartHeightPx}
            />
          </div>
        </Card>
      )}

      {showBiomass && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">
              Biomassa Viva (kg) e Mortalidade
            </h3>
            <span className="font-mono text-xs text-text-muted">
              Série temporal simulada
            </span>
          </div>
          <div className={`${chartHeightClass} w-full`}>
            <UPlotChart
              data={biomassData}
              series={biomassSeries}
              axes={biomassAxes}
              scales={biomassScales}
              plugins={biomassPlugins}
              syncId={syncId}
              height={chartHeightPx}
            />
          </div>
        </Card>
      )}

      {showAmmonia && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">
              Amônia (mg/L) e Temperatura (°C)
            </h3>
            <span className="font-mono text-xs text-text-muted">
              Série temporal simulada
            </span>
          </div>
          <div className={`${chartHeightClass} w-full`}>
            <UPlotChart
              data={ammoniaData}
              series={ammoniaSeries}
              axes={ammoniaAxes}
              scales={ammoniaScales}
              plugins={ammoniaPlugins}
              syncId={syncId}
              height={chartHeightPx}
            />
          </div>
        </Card>
      )}
    </div>
  );
}

/**
 * Renders synchronized uPlot telemetry charts for OD, biomass/mortality, and ammonia/temperature.
 */
export const TelemetryCharts = memo(function TelemetryCharts(
  props: TelemetryChartsProps
) {
  if (props.points.length === 0) {
    return <TelemetryChartsSkeleton compact={Boolean(props.compact)} />;
  }
  return <TelemetryChartsContent {...props} />;
});
