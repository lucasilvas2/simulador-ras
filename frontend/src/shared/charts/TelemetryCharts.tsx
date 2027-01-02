import { memo, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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

function formatHourTick(minute: number): string {
  const hours = Math.floor(minute / 60);
  const mins = minute % 60;
  return `${hours.toString().padStart(2, '0')}h${mins.toString().padStart(2, '0')}`;
}

function formatTooltipValue(
  value: number | string | ReadonlyArray<number | string> | undefined,
  _name: string | number | undefined,
  item: { dataKey?: unknown }
): string {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return value !== undefined ? String(value) : '';
  }
  const decimals = item?.dataKey === 'nh3MgL' ? 3 : 2;
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function renderFaultWindows(
  faultWindows: FaultWindow[],
  chartPrefix: string,
  totalSpanMinutes: number
) {
  return faultWindows.map((window, idx) => {
    const isLatest = idx === faultWindows.length - 1;
    const widthRatio =
      totalSpanMinutes > 0
        ? (window.endMinute - window.startMinute) / totalSpanMinutes
        : 1;
    const displayLabel =
      isLatest && widthRatio >= 0.1 ? window.label : '⚡';

    return (
      <ReferenceArea
        key={`${chartPrefix}-fault-${window.startMinute}-${window.endMinute}-${idx}`}
        x1={window.startMinute}
        x2={window.endMinute}
        fill="var(--status-warning-bg)"
        fillOpacity={0.75}
        label={{
          value: displayLabel,
          position: 'insideTop',
          fill: 'var(--status-warning-fg)',
          fontSize: 11,
          fontWeight: 600,
        }}
      />
    );
  });
}

function renderEventMarkers(
  eventMarkers: TelemetryEventMarker[],
  chartPrefix: string,
  totalSpanMinutes: number
) {
  const mealMinutes: number[] = [];
  for (const m of eventMarkers) {
    if (m.kind === 'MEAL_FEED' || m.kind === 'MEAL_FEED_HYPOXIA') {
      mealMinutes.push(m.minute);
    }
  }
  const minGap = totalSpanMinutes * 0.12;
  const tooManyMeals = mealMinutes.length > 4;

  let mealIdx = 0;
  return eventMarkers.map((marker, idx) => {
    const key = `${chartPrefix}-marker-${marker.minute}-${marker.kind}-${idx}`;
    const isMeal =
      marker.kind === 'MEAL_FEED' || marker.kind === 'MEAL_FEED_HYPOXIA';

    if (isMeal) {
      const prevGap =
        mealIdx > 0 ? Math.abs(marker.minute - mealMinutes[mealIdx - 1]) : Infinity;
      const nextGap =
        mealIdx + 1 < mealMinutes.length
          ? Math.abs(mealMinutes[mealIdx + 1] - marker.minute)
          : Infinity;
      mealIdx += 1;
      const isCrowded = tooManyMeals || prevGap < minGap || nextGap < minGap;
      const displayLabel = isCrowded ? '🍽️' : marker.label;
      const stroke =
        marker.kind === 'MEAL_FEED_HYPOXIA'
          ? 'var(--status-warning-fg)'
          : '#0284c7';

      return (
        <ReferenceLine
          key={key}
          x={marker.minute}
          stroke={stroke}
          strokeDasharray="4 3"
          label={{
            value: displayLabel,
            position: 'insideTopLeft',
            fill: stroke,
            fontSize: 10,
          }}
        />
      );
    }

    return (
      <ReferenceLine
        key={key}
        x={marker.minute}
        stroke="var(--brand-primary)"
        strokeDasharray="3 3"
      />
    );
  });
}

const MAX_VISIBLE_CHART_POINTS = 360;

export const TelemetryCharts = memo(function TelemetryCharts({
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

  const maxOd = useMemo(() => {
    let maxVal = 7;
    for (const p of visibleData) {
      if (p.odMgL > maxVal) maxVal = p.odMgL;
    }
    return Math.ceil(maxVal + 1);
  }, [visibleData]);

  if (points.length === 0) {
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
              <h3 className="text-sm font-semibold text-text-primary">
                {title}
              </h3>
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

  const odStroke = 'var(--brand-primary)';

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
  const displayedFaultWindows = showMarkers ? visibleFaultWindows : [];
  const displayedEventMarkers = showMarkers ? visibleEventMarkers : [];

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
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={visibleData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                {renderEventMarkers(displayedEventMarkers, 'od', totalSpanMinutes)}
                <ReferenceArea
                  y1={0}
                  y2={3}
                  fill="var(--status-critical-bg)"
                  fillOpacity={0.75}
                />
                {renderFaultWindows(displayedFaultWindows, 'od', totalSpanMinutes)}
                <ReferenceLine
                  y={5}
                  stroke="var(--status-stable-fg)"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Limiar Ideal (5,0 mg/L)',
                    position: 'insideTopLeft',
                    fill: 'var(--status-stable-fg)',
                    fontSize: 11,
                  }}
                />
                <ReferenceLine
                  y={3}
                  stroke="var(--status-critical-fg)"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Limiar Crítico (3,0 mg/L)',
                    position: 'insideBottomLeft',
                    fill: 'var(--status-critical-fg)',
                    fontSize: 11,
                  }}
                />
                <XAxis
                  dataKey="simulatedMinute"
                  tickFormatter={formatHourTick}
                  stroke="var(--text-muted)"
                  fontSize={12}
                />
                <YAxis
                  domain={[0, maxOd]}
                  stroke="var(--text-muted)"
                  fontSize={12}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                  formatter={formatTooltipValue}
                  labelFormatter={(label) =>
                    `Tempo simulado: ${formatHourTick(Number(label))}`
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="odMgL"
                  name="OD (mg/L)"
                  stroke={odStroke}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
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
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={visibleData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                {renderEventMarkers(displayedEventMarkers, 'bio', totalSpanMinutes)}
                {renderFaultWindows(displayedFaultWindows, 'bio', totalSpanMinutes)}
                <XAxis
                  dataKey="simulatedMinute"
                  tickFormatter={formatHourTick}
                  stroke="var(--text-muted)"
                  fontSize={12}
                />
                <YAxis
                  yAxisId="biomass"
                  stroke="var(--text-muted)"
                  fontSize={12}
                  unit=" kg"
                />
                <YAxis
                  yAxisId="mortality"
                  orientation="right"
                  domain={[0, 100]}
                  stroke="var(--text-muted)"
                  fontSize={12}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                  formatter={formatTooltipValue}
                  labelFormatter={(label) =>
                    `Tempo simulado: ${formatHourTick(Number(label))}`
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  yAxisId="biomass"
                  type="monotone"
                  dataKey="biomassKg"
                  name="Biomassa (kg)"
                  stroke="var(--brand-primary)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="mortality"
                  type="monotone"
                  dataKey="mortalityPct"
                  name="Mortalidade (%)"
                  stroke="var(--status-critical-fg)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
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
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={visibleData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                {renderEventMarkers(displayedEventMarkers, 'nh3', totalSpanMinutes)}
                {renderFaultWindows(displayedFaultWindows, 'nh3', totalSpanMinutes)}
                <XAxis
                  dataKey="simulatedMinute"
                  tickFormatter={formatHourTick}
                  stroke="var(--text-muted)"
                  fontSize={12}
                />
                <YAxis
                  yAxisId="temp"
                  stroke="var(--text-muted)"
                  fontSize={12}
                  unit="°C"
                />
                <YAxis
                  yAxisId="nh3"
                  orientation="right"
                  stroke="var(--text-muted)"
                  fontSize={12}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                  formatter={formatTooltipValue}
                  labelFormatter={(label) =>
                    `Tempo simulado: ${formatHourTick(Number(label))}`
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="tempC"
                  name="Temperatura (°C)"
                  stroke="var(--brand-primary)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="nh3"
                  type="monotone"
                  dataKey="nh3MgL"
                  name="NH₃ (mg/L)"
                  stroke="var(--status-warning-fg)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
});
