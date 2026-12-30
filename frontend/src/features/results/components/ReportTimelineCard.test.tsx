import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RunAlert, RunEvent } from '../../../shared/api/types';
import { ReportTimelineCard } from './ReportTimelineCard';

function makeEvent(overrides: Partial<RunEvent> & { id: string; kind: string }): RunEvent {
  return {
    eventId: overrides.id,
    runId: 'run-1',
    simulatedMinute: 60,
    action: overrides.kind,
    targetEventId: null,
    status: 'APPLIED',
    reason: null,
    details: {},
    occurredAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeAlert(
  overrides: Partial<RunAlert> & { id: string; simulatedMinute: number }
): RunAlert {
  return {
    eventId: overrides.id,
    runId: 'run-1',
    severity: 'WARNING',
    alertType: 'HIGH_NITRITE',
    metric: 'no2MgL',
    value: 0.85,
    threshold: 0.5,
    message: 'Nitrito acima do limite',
    occurredAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('ReportTimelineCard', () => {
  it('omits internal lifecycle events and cancellation meta-actions', () => {
    const events: RunEvent[] = [
      makeEvent({ id: 'ev-start', kind: 'RUN_STARTED', simulatedMinute: 0 }),
      makeEvent({
        id: 'ev-speed',
        kind: 'CONTROL',
        action: 'SET_SPEED',
        simulatedMinute: 15,
      }),
      makeEvent({
        id: 'ev-cancel-sched',
        kind: 'CANCEL_SCHEDULED',
        action: 'CANCEL_SCHEDULED',
        simulatedMinute: 20,
      }),
      makeEvent({
        id: 'ev-cancel-meal',
        kind: 'INTERVENTION',
        action: 'CANCEL_NEXT_MEAL',
        simulatedMinute: 25,
      }),
      makeEvent({
        id: 'ev-fault',
        kind: 'FAULT_STARTED',
        action: 'AERATION_OFF',
        simulatedMinute: 60,
        details: { durationMinutes: 30 },
      }),
    ];

    render(<ReportTimelineCard events={events} alerts={[]} />);

    expect(screen.queryByText(/RUN_STARTED/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/SET_SPEED/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/CANCEL_SCHEDULED/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/CANCEL_NEXT_MEAL/i)).not.toBeInTheDocument();
    expect(screen.getByText('Queda de Energia (30 min)')).toBeInTheDocument();
  });

  it('converts FAULT_STARTED TEMP_CHANGE, normal/hypoxia MEAL_FEED, and nitrite alerts to human language without raw keys or Status: APPLIED', () => {
    const events: RunEvent[] = [
      makeEvent({
        id: 'ev-temp',
        kind: 'FAULT_STARTED',
        action: 'TEMP_CHANGE',
        simulatedMinute: 90,
        details: { targetTempCelsius: 31.5 },
      }),
      makeEvent({
        id: 'ev-meal-ok',
        kind: 'MEAL_FEED',
        simulatedMinute: 420,
        details: { ingestedKg: 2.5 },
      }),
      makeEvent({
        id: 'ev-meal-hypoxia',
        kind: 'MEAL_FEED',
        simulatedMinute: 720,
        details: { hypoxiaSkipped: true, uneatenFeedKg: 1.8 },
      }),
    ];

    const alerts: RunAlert[] = [
      makeAlert({
        id: 'al-no2',
        simulatedMinute: 150,
        severity: 'CRITICAL',
        alertType: 'HIGH_NITRITE',
        metric: 'no2MgL',
        value: 1.25,
        threshold: 0.5,
      }),
    ];

    const { container } = render(
      <ReportTimelineCard events={events} alerts={alerts} />
    );

    expect(screen.getByText('Alteração Térmica → 31,5 °C')).toBeInTheDocument();
    expect(screen.getByText('2,50 kg ingerido')).toBeInTheDocument();
    expect(
      screen.getByText('Não ingerido (OD < 3,0 mg/L · sobra 1,80 kg)')
    ).toBeInTheDocument();
    expect(screen.getByText('Nitrito elevado (NO₂⁻)')).toBeInTheDocument();
    expect(screen.getByText(/1,25 mg\/L/)).toBeInTheDocument();

    expect(container.textContent).not.toContain('no2MgL');
    expect(container.textContent).not.toContain('Status: APPLIED');
    expect(container.textContent).not.toContain('TEMP_CHANGE');
  });

  it('groups consecutive nitrite alerts with peak value and toggles individual occurrences on click', () => {
    const alerts: RunAlert[] = [
      makeAlert({
        id: 'al-1',
        simulatedMinute: 120,
        severity: 'WARNING',
        value: 0.65,
        threshold: 0.5,
      }),
      makeAlert({
        id: 'al-2',
        simulatedMinute: 125,
        severity: 'CRITICAL',
        value: 1.4,
        threshold: 0.5,
      }),
      makeAlert({
        id: 'al-3',
        simulatedMinute: 130,
        severity: 'WARNING',
        value: 0.9,
        threshold: 0.5,
      }),
    ];

    render(<ReportTimelineCard events={[]} alerts={alerts} />);

    expect(screen.getByText('Nitrito elevado (NO₂⁻)')).toBeInTheDocument();
    expect(screen.getByText(/Pico: 1,40 mg\/L/)).toBeInTheDocument();
    expect(screen.getByText(/1 agrupado/i)).toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /3 ocorrências/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('02h05')).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);

    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('02h00')).toBeInTheDocument();
    expect(screen.getByText('02h05')).toBeInTheDocument();
    expect(screen.getByText('02h10')).toBeInTheDocument();
    expect(screen.getByText('1,40 mg/L')).toBeInTheDocument();

    fireEvent.click(toggleBtn);

    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('02h05')).not.toBeInTheDocument();
  });

  it('filters items by Falhas, Alertas, and Tratos', () => {
    const events: RunEvent[] = [
      makeEvent({
        id: 'ev-fault',
        kind: 'FAULT_STARTED',
        action: 'AERATION_OFF',
        simulatedMinute: 60,
        details: { durationMinutes: 20 },
      }),
      makeEvent({
        id: 'ev-meal',
        kind: 'MEAL_FEED',
        simulatedMinute: 420,
        details: { ingestedKg: 3.0 },
      }),
    ];
    const alerts: RunAlert[] = [
      makeAlert({
        id: 'al-no2',
        simulatedMinute: 120,
        value: 0.75,
      }),
    ];

    render(<ReportTimelineCard events={events} alerts={alerts} />);

    // Todos (default)
    expect(screen.getByText('Queda de Energia (20 min)')).toBeInTheDocument();
    expect(screen.getByText('Nitrito elevado (NO₂⁻)')).toBeInTheDocument();
    expect(screen.getByText('Trato Alimentar')).toBeInTheDocument();

    // Falhas
    fireEvent.click(screen.getByRole('button', { name: 'Falhas' }));
    expect(screen.getByText('Queda de Energia (20 min)')).toBeInTheDocument();
    expect(screen.queryByText('Nitrito elevado (NO₂⁻)')).not.toBeInTheDocument();
    expect(screen.queryByText('Trato Alimentar')).not.toBeInTheDocument();

    // Alertas
    fireEvent.click(screen.getByRole('button', { name: 'Alertas' }));
    expect(screen.queryByText('Queda de Energia (20 min)')).not.toBeInTheDocument();
    expect(screen.getByText('Nitrito elevado (NO₂⁻)')).toBeInTheDocument();
    expect(screen.queryByText('Trato Alimentar')).not.toBeInTheDocument();

    // Tratos
    fireEvent.click(screen.getByRole('button', { name: 'Tratos' }));
    expect(screen.queryByText('Queda de Energia (20 min)')).not.toBeInTheDocument();
    expect(screen.queryByText('Nitrito elevado (NO₂⁻)')).not.toBeInTheDocument();
    expect(screen.getByText('Trato Alimentar')).toBeInTheDocument();
  });
});
