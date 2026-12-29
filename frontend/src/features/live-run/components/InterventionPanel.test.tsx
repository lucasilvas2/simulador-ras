import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunEvent } from '../../../shared/api/types';
import { InterventionPanel } from './InterventionPanel';

describe('InterventionPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exige parâmetros explícitos para injetar falhas (durationMinutes, targetTempCelsius, extraFeedKg)', async () => {
    const interveneSpy = vi.spyOn(runsApi, 'intervene').mockResolvedValue(undefined);

    render(
      <InterventionPanel
        runId="run-1"
        runStatus="RUNNING"
        events={[]}
      />
    );

    // Tenta injetar AERATION_OFF sem preencher durationMinutes
    fireEvent.click(screen.getByRole('button', { name: /desligar aeração/i }));
    expect(interveneSpy).not.toHaveBeenCalled();

    // Preenche durationMinutes e envia
    fireEvent.change(screen.getByLabelText(/duração da falha/i), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: /desligar aeração/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'INJECT',
        eventType: 'AERATION_OFF',
        params: { durationMinutes: 30 },
      });
    });

    // Tenta injetar TEMP_CHANGE sem targetTempCelsius
    fireEvent.click(screen.getByRole('button', { name: /alterar temperatura/i }));
    expect(interveneSpy).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/temperatura alvo/i), {
      target: { value: '32' },
    });
    fireEvent.click(screen.getByRole('button', { name: /alterar temperatura/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'INJECT',
        eventType: 'TEMP_CHANGE',
        params: { targetTempCelsius: 32 },
      });
    });

    // Tenta injetar OVERFEEDING sem extraFeedKg
    fireEvent.click(screen.getByRole('button', { name: /lançar superalimentação/i }));
    expect(interveneSpy).toHaveBeenCalledTimes(2);

    fireEvent.change(screen.getByLabelText(/ração extra/i), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /lançar superalimentação/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'INJECT',
        eventType: 'OVERFEEDING',
        params: { extraFeedKg: 5 },
      });
    });
  });

  it('exibe OVERFEEDING já executado como irreversível (sem botão de desfazer) e oferece Religar aeração quando AERATION_OFF está ativo', async () => {
    const interveneSpy = vi.spyOn(runsApi, 'intervene').mockResolvedValue(undefined);

    const events: RunEvent[] = [
      {
        id: 'ev-overfeed',
        eventId: 'ev-overfeed',
        runId: 'run-1',
        simulatedMinute: 10,
        kind: 'OVERFEEDING',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { extraFeedKg: 4 },
        occurredAt: '2026-12-28T10:10:00Z',
      },
      {
        id: 'ev-aeration',
        eventId: 'ev-aeration',
        runId: 'run-1',
        simulatedMinute: 15,
        kind: 'AERATION_OFF',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { durationMinutes: 30 },
        occurredAt: '2026-12-28T10:15:00Z',
      },
    ];

    render(
      <InterventionPanel
        runId="run-1"
        runStatus="RUNNING"
        events={events}
      />
    );

    // OVERFEEDING deve aparecer como irreversível e sem botão de desfazer
    expect(screen.getByText(/irreversível/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /desfazer/i })).not.toBeInTheDocument();

    // AERATION_OFF ativo oferece "Religar aeração"
    const restoreBtn = screen.getByRole('button', { name: /religar aeração/i });
    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'RESTORE_AERATION',
      });
    });
  });
});
