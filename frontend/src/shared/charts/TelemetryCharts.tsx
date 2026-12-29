import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TelemetryPoint } from '../api/types';
import { Card } from '../ui/Card';

export interface TelemetryChartsProps {
  points: TelemetryPoint[];
  syncId?: string;
}

interface ChartPoint extends TelemetryPoint {
  mortalityPct: number;
}

function formatMinuteTick(minute: number): string {
  return `${minute}m`;
}

export function TelemetryCharts({
  points,
  syncId = 'ras-live',
}: TelemetryChartsProps) {
  if (points.length === 0) {
    return (
      <Card>
        <p className="text-sm text-text-muted">
          Aguardando os primeiros pontos de telemetria para exibir as curvas
          temporais.
        </p>
      </Card>
    );
  }

  const chartData: ChartPoint[] = points.map((point) => ({
    ...point,
    mortalityPct: Number(Math.max(0, 100 - point.survivalPct).toFixed(2)),
  }));

  const maxOd = Math.max(8, ...chartData.map((p) => p.odMgL + 1));

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">
            Oxigênio Dissolvido (OD · mg/L)
          </h3>
          <span className="text-xs text-text-muted">
            Faixas: Ideal ≥ 5,0 · Alerta 3,0–4,9 · Crítico &lt; 3,0 mg/L
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} syncId={syncId}>
              <CartesianGrid
                stroke="var(--border-default)"
                strokeDasharray="3 3"
              />
              <ReferenceArea
                y1={5}
                y2={maxOd}
                fill="var(--status-stable-bg)"
                fillOpacity={0.75}
              />
              <ReferenceArea
                y1={3}
                y2={5}
                fill="var(--status-warning-bg)"
                fillOpacity={0.75}
              />
              <ReferenceArea
                y1={0}
                y2={3}
                fill="var(--status-critical-bg)"
                fillOpacity={0.85}
              />
              <XAxis
                dataKey="simulatedMinute"
                tickFormatter={formatMinuteTick}
                stroke="var(--text-muted)"
                fontSize={12}
              />
              <YAxis
                domain={[0, maxOd]}
                stroke="var(--text-muted)"
                fontSize={12}
                unit=" mg/L"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                }}
                labelFormatter={(label) => `Minuto simulado: ${label} min`}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="odMgL"
                name="OD (mg/L)"
                stroke="var(--brand-primary)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">
            Temperatura (°C) e Amônia Tóxica (NH₃ · mg/L)
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="simulatedMinute"
                  tickFormatter={formatMinuteTick}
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
                  labelFormatter={(label) => `Minuto simulado: ${label} min`}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  yAxisId="temp"
                  type="monotone"
                  dataKey="tempC"
                  name="Temperatura (°C)"
                  stroke="var(--status-warning-fg)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="nh3"
                  type="monotone"
                  dataKey="nh3MgL"
                  name="NH₃ (mg/L)"
                  stroke="var(--status-critical-fg)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">
            Biomassa (kg) e Mortalidade Acumulada (%)
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} syncId={syncId}>
                <CartesianGrid
                  stroke="var(--border-default)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="simulatedMinute"
                  tickFormatter={formatMinuteTick}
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
                  labelFormatter={(label) => `Minuto simulado: ${label} min`}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  yAxisId="biomass"
                  type="monotone"
                  dataKey="biomassKg"
                  name="Biomassa (kg)"
                  stroke="var(--status-stable-fg)"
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
      </div>
    </div>
  );
}
