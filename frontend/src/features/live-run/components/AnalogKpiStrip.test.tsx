import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TelemetryPoint } from '../../../shared/api/types';
import { AnalogKpiStrip } from './AnalogKpiStrip';

const samplePoint: TelemetryPoint = {
  runId: 'run-1',
  simulatedMinute: 145,
  odMgL: 4.45,
  odSatPct: 58,
  tempC: 28,
  ph: 7.2,
  tanMgL: 0.85,
  nh3MgL: 0.015,
  no2MgL: 0.1,
  co2MgL: 8,
  alkalinityMgLCaCO3: 80,
  livingFishCount: 1984,
  avgWeightGrams: 625,
  biomassKg: 1240,
  survivalPct: 99.2,
  fcr: 1.38,
  cumulativeFeedKg: 45,
};

describe('AnalogKpiStrip', () => {
  it('renders 4 analog KPIs with NH3 + TAN readout and focused survival scale', () => {
    render(<AnalogKpiStrip latestPoint={samplePoint} volumeM3={50} />);

    expect(screen.getByText('Oxigênio Dissolvido (OD)')).toBeInTheDocument();
    expect(screen.getByText('4,45 mg/L')).toBeInTheDocument();
    expect(screen.getByText('Amônia (NH₃ / TAN)')).toBeInTheDocument();
    expect(screen.getByText(/TAN 0,85 mg\/L/)).toBeInTheDocument();
    expect(screen.getByText(/Escala 80–100%/)).toBeInTheDocument();
    expect(screen.getAllByRole('progressbar')).toHaveLength(4);
  });

  it('renders placeholder dash without Estável badge when FCR is zero (undefined before first gain)', () => {
    render(
      <AnalogKpiStrip
        latestPoint={{ ...samplePoint, fcr: 0, cumulativeFeedKg: 0 }}
        volumeM3={50}
      />,
    );

    const caCard = screen.getByText('Conversão Alimentar (CA)').closest('div')?.parentElement;
    expect(caCard).not.toBeNull();
    expect(caCard).toHaveTextContent('—');
    expect(caCard).not.toHaveTextContent('0,00');
    expect(caCard).not.toHaveTextContent('Estável');
    expect(
      screen.getByRole('button', {
        name: 'Explicação sobre Conversão Alimentar indisponível',
      }),
    ).toBeInTheDocument();
  });
});
