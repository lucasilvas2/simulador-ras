import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TelemetryPoint } from '../api/types';
import { TelemetryCharts } from './TelemetryCharts';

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
});
