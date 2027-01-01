import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LiveTopHud } from './LiveTopHud';

describe('LiveTopHud', () => {
  it('shows progress clock, next scheduled fault countdown, and report CTA when finished', () => {
    render(
      <MemoryRouter>
        <LiveTopHud
          runId="run-1"
          title="Tanque 01 (50 m³)"
          topBarStatus="WARNING"
          topBarLabel="Atenção"
          verb="Simulando"
          currentMinute={145}
          plannedMinutes={720}
          speedMultiplier={2}
          nextScheduled={{ minute: 180, title: 'Queda de Energia' }}
          status="COMPLETED"
          error={null}
          isReconnecting={false}
          isFinished={true}
          onControlSuccess={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/02h25 \/ 12h00/)).toBeInTheDocument();
    expect(screen.getByText(/2x \(1 s = 20 min\)/)).toBeInTheDocument();
    expect(screen.getByText(/Próxima falha em 35 min/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /ver relatório individual/i })
    ).toBeInTheDocument();
  });
});
