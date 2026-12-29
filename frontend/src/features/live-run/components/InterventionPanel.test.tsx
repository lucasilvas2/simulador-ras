import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunEvent } from '../../../shared/api/types';
import { InterventionPanel } from './InterventionPanel';

describe('InterventionPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exige parâmetros explícitos para injetar falhas via abas segmentadas (durationMinutes, targetTempCelsius, extraFeedKg)', async () => {
    const interveneSpy = vi.spyOn(runsApi, 'intervene').mockResolvedValue(undefined);

    render(
      <InterventionPanel
        runId="run-1"
        runStatus="RUNNING"
        events={[]}
      />
    );

    // Aba padrão: Aeração — tenta aplicar sem preencher durationMinutes
    fireEvent.click(screen.getByRole('button', { name: /aplicar agora/i }));
    expect(interveneSpy).not.toHaveBeenCalled();

    // Preenche durationMinutes e envia
    fireEvent.change(screen.getByLabelText(/duração/i), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: /aplicar agora/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'INJECT',
        eventType: 'AERATION_OFF',
        params: { durationMinutes: 30 },
      });
    });

    // Muda para aba Temp. (°C) — tenta aplicar sem targetTempCelsius
    fireEvent.click(screen.getByRole('tab', { name: /temp\. \(°c\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /aplicar agora/i }));
    expect(interveneSpy).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/temperatura alvo/i), {
      target: { value: '32' },
    });
    fireEvent.click(screen.getByRole('button', { name: /aplicar agora/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'INJECT',
        eventType: 'TEMP_CHANGE',
        params: { targetTempCelsius: 32 },
      });
    });

    // Muda para aba Ração (kg) — tenta aplicar sem extraFeedKg
    fireEvent.click(screen.getByRole('tab', { name: /ração \(kg\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /aplicar agora/i }));
    expect(interveneSpy).toHaveBeenCalledTimes(2);

    fireEvent.change(screen.getByLabelText(/ração extra/i), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /aplicar agora/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'INJECT',
        eventType: 'OVERFEEDING',
        params: { extraFeedKg: 5 },
      });
    });
  });

  it('exibe Estado dos eventos (física real) com OVERFEEDING irreversível, Religar aeração e Ajustar °C', async () => {
    const interveneSpy = vi.spyOn(runsApi, 'intervene').mockResolvedValue(undefined);

    const events: RunEvent[] = [
      {
        id: 'ev-overfeed',
        eventId: 'ev-overfeed',
        runId: 'run-1',
        simulatedMinute: 75,
        kind: 'OVERFEEDING',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { extraFeedKg: 2.5 },
        occurredAt: '2026-12-28T10:10:00Z',
      },
      {
        id: 'ev-temp',
        eventId: 'ev-temp',
        runId: 'run-1',
        simulatedMinute: 100,
        kind: 'TEMP_CHANGE',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { targetTempCelsius: 31.5 },
        occurredAt: '2026-12-28T10:12:00Z',
      },
      {
        id: 'ev-aeration',
        eventId: 'ev-aeration',
        runId: 'run-1',
        simulatedMinute: 120,
        kind: 'AERATION_OFF',
        action: 'INJECT',
        targetEventId: null,
        status: 'APPLIED',
        reason: null,
        details: { durationMinutes: 45 },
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

    expect(screen.getByText(/estado dos eventos \(física real\)/i)).toBeInTheDocument();

    // OVERFEEDING deve aparecer como irreversível e sem botão de desfazer
    expect(screen.getByText(/irreversível/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /desfazer/i })).not.toBeInTheDocument();

    // TEMP_CHANGE oferece "Ajustar °C" que muda para a aba Temp. (°C)
    const adjustTempBtn = screen.getByRole('button', { name: /ajustar °c/i });
    fireEvent.click(adjustTempBtn);
    expect(screen.getByLabelText(/temperatura alvo/i)).toBeInTheDocument();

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
