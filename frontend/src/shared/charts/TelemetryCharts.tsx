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
import type { TelemetryPoint } from '../api/types';
import { Card } from '../ui/Card';

export interface FaultWindow {
  startMinute: number;
  endMinute: number;
  label: string;
}

export interface TelemetryEventMarker {
  minute: number;
  label: string;
  kind: string;
}

export type TelemetryChartKey = 'od' | 'biomass' | 'ammonia';

export interface TelemetryChartsProps {
  points: TelemetryPoint[];
  syncId?: string;
  faultWindows?: FaultWindow[];
  eventMarkers?: TelemetryEventMarker[];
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

function renderEventMarkers(
  eventMarkers: TelemetryEventMarker[],
  chartPrefix: string
) {
  return eventMarkers.map((marker, idx) => {
    const key = `${chartPrefix}-marker-${marker.minute}-${marker.kind}-${idx}`;

    if (marker.kind === 'MEAL_FEED') {
      return (
        <ReferenceLine
          key={key}
          x={marker.minute}
          stroke="#0284c7"
          strokeDasharray="4 3"
          label={{
            value: marker.label,
            position: 'insideTopLeft',
            fill: '#0284c7',
            fontSize: 10,
          }}
        />
      );
    }

    if (marker.kind === 'MEAL_FEED_HYPOXIA') {
      return (
        <ReferenceLine
          key={key}
          x={marker.minute}
          stroke="var(--status-warning-fg)"
          strokeDasharray="4 3"
          label={{
            value: marker.label,
            position: 'insideTopLeft',
            fill: 'var(--status-warning-fg)',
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

export function TelemetryCharts({
  points,
  syncId = 'ras-live',
  faultWindows = [],
  eventMarkers = [],
  visibleCharts = ['od', 'biomass', 'ammonia'],
  compact = false,
}: TelemetryChartsProps) {
  const chartHeightClass = compact ? 'h-44' : 'h-56';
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

  const chartData: ChartPoint[] = points.map((point) => ({
    ...point,
    mortalityPct: Number(Math.max(0, 100 - point.survivalPct).toFixed(2)),
  }));

  const maxOd = Math.ceil(Math.max(8, ...chartData.map((p) => p.odMgL + 1)));
  const minOd = Math.min(...chartData.map((p) => p.odMgL));
  const odStroke =
    minOd < 3.0 ? 'var(--status-critical-fg)' : 'var(--brand-primary)';

  const showOd = visibleCharts.includes('od');
  const showBiomass = visibleCharts.includes('biomass');
  const showAmmonia = visibleCharts.includes('ammonia');

  return (
    <div className={compact ? 'ras-fade-in space-y-3' : 'ras-fade-in space-y-4'}>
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
              <LineChart data={chartData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                {renderEventMarkers(eventMarkers, 'od')}
                <ReferenceArea
                  y1={0}
                  y2={3}
                  fill="var(--status-critical-bg)"
                  fillOpacity={0.75}
                />
                {faultWindows.map((window, idx) => (
                  <ReferenceArea
                    key={`${window.startMinute}-${window.endMinute}-${idx}`}
                    x1={window.startMinute}
                    x2={window.endMinute}
                    fill="var(--status-warning-bg)"
                    fillOpacity={0.75}
                    label={{
                      value: window.label,
                      position: 'insideTop',
                      fill: 'var(--status-warning-fg)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                ))}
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
              <LineChart data={chartData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                {renderEventMarkers(eventMarkers, 'bio')}
                {faultWindows.map((window, idx) => (
                  <ReferenceArea
                    key={`bio-${window.startMinute}-${window.endMinute}-${idx}`}
                    x1={window.startMinute}
                    x2={window.endMinute}
                    fill="var(--status-warning-bg)"
                    fillOpacity={0.75}
                    label={{
                      value: window.label,
                      position: 'insideTop',
                      fill: 'var(--status-warning-fg)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                ))}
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
              <LineChart data={chartData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                {renderEventMarkers(eventMarkers, 'nh3')}
                {faultWindows.map((window, idx) => (
                  <ReferenceArea
                    key={`nh3-${window.startMinute}-${window.endMinute}-${idx}`}
                    x1={window.startMinute}
                    x2={window.endMinute}
                    fill="var(--status-warning-bg)"
                    fillOpacity={0.75}
                    label={{
                      value: window.label,
                      position: 'insideTop',
                      fill: 'var(--status-warning-fg)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                ))}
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
}
