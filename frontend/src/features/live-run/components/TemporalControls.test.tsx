import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runsApi } from '../../../shared/api/runsApi';
import { TemporalControls } from './TemporalControls';

describe('TemporalControls', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('invoca onControlSuccess ao clicar em um acelerador de velocidade (ex.: 5x)', async () => {
    const controlSpy = vi
      .spyOn(runsApi, 'control')
      .mockResolvedValue(undefined);
    const onControlSuccess = vi.fn();

    render(
      <TemporalControls
        runId="run-123"
        status="RUNNING"
        speedMultiplier={1}
        onControlSuccess={onControlSuccess}
      />
    );

    const btn1x = screen.getByRole('button', { name: '1x' });
    const btn5x = screen.getByRole('button', { name: '5x' });

    expect(btn1x).toHaveAttribute('aria-pressed', 'true');
    expect(btn5x).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(btn5x);

    await waitFor(() => {
      expect(controlSpy).toHaveBeenCalledWith('run-123', {
        action: 'SET_SPEED',
        speedMultiplier: 5,
      });
      expect(onControlSuccess).toHaveBeenCalledWith('SET_SPEED', 5);
    });
  });

  it('exibe a legenda discreta da base temporal 1x = 10 min simulados/s', () => {
    render(
      <TemporalControls
        runId="run-123"
        status="RUNNING"
        speedMultiplier={1}
      />
    );

    expect(
      screen.getByText('Base 1x = 10 min simulados/s')
    ).toBeInTheDocument();
  });
});
