import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RunEvent, TankResponse, TelemetryPoint } from '../../../shared/api/types';
import { TankSchematicCard } from './TankSchematicCard';

const tank: TankResponse = {
  id: 't1',
  name: 'Tanque 01',
  volumeM3: 50,
  totalSystemVolumeM3: 60,
  maxDensityKgM3: 40,
  aerationCapacity: 100,
  recirculationFlowM3h: 12,
  freshWaterFlowM3h: 1,
};

const point: TelemetryPoint = {
  runId: 'r1',
  simulatedMinute: 102,
  odMgL: 4.45,
  odSatPct: 58,
  tempC: 31.5,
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

describe('TankSchematicCard', () => {
  it('displays aerator state, recent temperature application highlight (<=5 min), density and continuous feed', () => {
    const events: RunEvent[] = [
      {
        id: 'e1',
        eventId: 'e1',
        runId: 'r1',
        simulatedMinute: 100,
        kind: 'TEMP_CHANGE',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { targetTempCelsius: 31.5 },
        occurredAt: '2026-12-29T12:00:00Z',
      },
    ];

    render(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={events}
        currentMinute={102}
      />
    );

    expect(screen.getByText(/Aerador: LIGADO/i)).toBeInTheDocument();
    expect(screen.getByText(/Aplicada agora/i)).toBeInTheDocument();
    expect(screen.getByText(/24,8 kg\/m³/)).toBeInTheDocument();
    expect(screen.getByText(/Trato contínuo/i)).toBeInTheDocument();
  });

  it('formats recirculation flow with comma and renders tank stage with min-h-[168px]', () => {
    const { container } = render(
      <TankSchematicCard
        latestPoint={point}
        tank={{ ...tank, recirculationFlowM3h: 13.33 }}
        events={[]}
        currentMinute={102}
      />
    );

    expect(screen.getByText(/13,3 m³\/h/)).toBeInTheDocument();
    const stage = container.querySelector('.min-h-\\[168px\\]');
    expect(stage).not.toBeNull();
  });

  it('renders discrete meal frequency when feedMealsPerDay is provided', () => {
    render(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={[]}
        currentMinute={102}
        feedMealsPerDay={4}
      />
    );

    expect(screen.getByText('Trato 4×/dia')).toBeInTheDocument();
    expect(screen.queryByText(/Trato contínuo/i)).not.toBeInTheDocument();
  });

  it('shows Aerador: DESLIGADO on FAULT_STARTED/AERATION_OFF and restores LIGADO on FAULT_ENDED', () => {
    const startedEvent: RunEvent = {
      id: 'ev-start',
      eventId: 'ev-start',
      runId: 'r1',
      simulatedMinute: 100,
      kind: 'FAULT_STARTED',
      action: 'AERATION_OFF',
      targetEventId: 'inject-AERATION_OFF-100',
      status: 'APPLIED',
      reason: null,
      details: { durationMinutes: 10 },
      occurredAt: '2026-12-29T12:00:00Z',
    };

    const { rerender } = render(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={[startedEvent]}
        currentMinute={102}
      />
    );

    expect(screen.getByText(/Aerador: DESLIGADO \(01h40\)/i)).toBeInTheDocument();

    const endedEvent: RunEvent = {
      ...startedEvent,
      id: 'ev-end',
      eventId: 'ev-end',
      simulatedMinute: 110,
      kind: 'FAULT_ENDED',
    };

    rerender(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={[startedEvent, endedEvent]}
        currentMinute={112}
      />
    );

    expect(screen.getByText(/Aerador: LIGADO/i)).toBeInTheDocument();
  });

  it('renders the isometric tank canvas layer behind operational badges', () => {
    const { container } = render(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={[]}
        currentMinute={102}
        isPaused={false}
      />
    );

    const canvas = container.querySelector('canvas[aria-hidden="true"]');
    expect(canvas).not.toBeNull();
    expect(screen.getByText('Aerador: LIGADO')).toBeInTheDocument();
  });

  it('shows Ração extra badge within 15 simulated minutes and hides it afterwards', () => {
    const overfeedEvent: RunEvent = {
      id: 'ev-overfeed',
      eventId: 'ev-overfeed',
      runId: 'r1',
      simulatedMinute: 100,
      kind: 'OVERFEEDING',
      action: 'INJECT',
      targetEventId: null,
      status: 'APPLIED',
      reason: null,
      details: { extraFeedKg: 2 },
      occurredAt: '2026-12-29T12:00:00Z',
    };

    const { rerender } = render(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={[overfeedEvent]}
        currentMinute={110}
      />
    );

    expect(screen.getByText(/Ração extra \(01h40\)/i)).toBeInTheDocument();

    rerender(
      <TankSchematicCard
        latestPoint={point}
        tank={tank}
        events={[overfeedEvent]}
        currentMinute={120}
      />
    );

    expect(screen.queryByText(/Ração extra/i)).not.toBeInTheDocument();
  });

  it('uses Snowflake for cold, Thermometer for normal, and Flame for warm temperature', () => {
    const { rerender } = render(
      <TankSchematicCard
        latestPoint={{ ...point, tempC: 18.0 }}
        tank={tank}
        events={[]}
        currentMinute={102}
      />
    );
    expect(screen.getByTestId('temp-icon-cold')).toBeInTheDocument();

    rerender(
      <TankSchematicCard
        latestPoint={{ ...point, tempC: 27.0 }}
        tank={tank}
        events={[]}
        currentMinute={102}
      />
    );
    expect(screen.getByTestId('temp-icon-normal')).toBeInTheDocument();

    rerender(
      <TankSchematicCard
        latestPoint={{ ...point, tempC: 32.0 }}
        tank={tank}
        events={[]}
        currentMinute={102}
      />
    );
    expect(screen.getByTestId('temp-icon-warm')).toBeInTheDocument();
  });
});
