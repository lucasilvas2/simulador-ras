import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { runsApi } from '../../../shared/api/runsApi';
import type { ActionTimelineItem } from '../utils/deriveActionTimeline';
import { ActionTimelineCard } from './ActionTimelineCard';

describe('ActionTimelineCard', () => {
  it('calls CANCEL_SCHEDULED with targetEventId and shows inline error on failure', async () => {
    const interveneSpy = vi
      .spyOn(runsApi, 'intervene')
      .mockRejectedValueOnce(new Error('Falha já iniciada'));

    const items: ActionTimelineItem[] = [
      {
        id: 'sched-1',
        faultEventId: 'fault-1',
        kind: 'AERATION_OFF',
        title: 'Queda de Energia (45 min)',
        subtitle: 'Agendada p/ 03h00 (em 35 min)',
        minute: 180,
        status: 'SCHEDULED',
        reversible: true,
        canCancel: true,
      },
      {
        id: 'applied-1',
        faultEventId: null,
        kind: 'OVERFEEDING',
        title: 'Superalimentação (+2,5 kg)',
        subtitle: 'Aplicada às 01h15 · Irreversível',
        minute: 75,
        status: 'APPLIED',
        reversible: false,
        canCancel: false,
      },
    ];

    render(<ActionTimelineCard runId="run-1" items={items} />);

    expect(screen.getByText('Queda de Energia (45 min)')).toBeInTheDocument();
    expect(screen.getByText('Aplicada às 01h15 · Irreversível')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'CANCEL_SCHEDULED',
        targetEventId: 'fault-1',
      });
    });
    expect(await screen.findByText('Falha já iniciada')).toBeInTheDocument();
  });

  it('displays rejectionError in inline alert when provided', () => {
    render(
      <ActionTimelineCard
        runId="run-1"
        items={[]}
        rejectionError="Não foi possível cancelar: evento já em execução."
      />
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Não foi possível cancelar: evento já em execução.'
    );
  });
});
