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
        category: 'FAULT',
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
        category: 'FAULT',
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

  it('switches visible items when clicking filter pills Todos, Falhas, and Tratos', () => {
    const items: ActionTimelineItem[] = [
      {
        id: 'fault-1',
        faultEventId: 'f-1',
        kind: 'AERATION_OFF',
        category: 'FAULT',
        title: 'Queda de Energia (45 min)',
        subtitle: 'Agendada p/ 03h00',
        minute: 180,
        status: 'SCHEDULED',
        reversible: true,
        canCancel: true,
      },
      {
        id: 'meal-1',
        faultEventId: null,
        kind: 'MEAL_FEED',
        category: 'MEAL',
        title: 'Trato Alimentar (1/3)',
        subtitle: 'APLICADO ÀS 07h00 · 1,20 kg ingerido',
        minute: 420,
        status: 'APPLIED',
        reversible: false,
        canCancel: false,
      },
    ];

    render(<ActionTimelineCard runId="run-1" items={items} />);

    const todosBtn = screen.getByRole('button', { name: 'Todos' });
    const falhasBtn = screen.getByRole('button', { name: 'Falhas' });
    const tratosBtn = screen.getByRole('button', { name: 'Tratos' });

    expect(todosBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Queda de Energia (45 min)')).toBeInTheDocument();
    expect(screen.getByText('Trato Alimentar (1/3)')).toBeInTheDocument();

    fireEvent.click(falhasBtn);
    expect(falhasBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Queda de Energia (45 min)')).toBeInTheDocument();
    expect(screen.queryByText('Trato Alimentar (1/3)')).not.toBeInTheDocument();

    fireEvent.click(tratosBtn);
    expect(tratosBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Queda de Energia (45 min)')).not.toBeInTheDocument();
    expect(screen.getByText('Trato Alimentar (1/3)')).toBeInTheDocument();

    fireEvent.click(todosBtn);
    expect(todosBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Queda de Energia (45 min)')).toBeInTheDocument();
    expect(screen.getByText('Trato Alimentar (1/3)')).toBeInTheDocument();
  });

  it('calls CANCEL_NEXT_MEAL with eventType MEAL_FEED when clicking Cancelar on next meal item', async () => {
    const interveneSpy = vi
      .spyOn(runsApi, 'intervene')
      .mockResolvedValueOnce(undefined as never);

    const items: ActionTimelineItem[] = [
      {
        id: 'meal-next',
        faultEventId: null,
        kind: 'MEAL_FEED',
        category: 'MEAL',
        title: 'Próx. Trato (2/3)',
        subtitle: '+ 1 trato hoje: 19h00',
        minute: 780,
        status: 'SCHEDULED',
        reversible: true,
        canCancel: true,
        cancelAction: 'CANCEL_NEXT_MEAL',
      },
    ];

    render(<ActionTimelineCard runId="run-1" items={items} />);

    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }));

    await waitFor(() => {
      expect(interveneSpy).toHaveBeenCalledWith('run-1', {
        action: 'CANCEL_NEXT_MEAL',
        eventType: 'MEAL_FEED',
      });
    });
  });

  it('renders Cancelamento confirmado badge and no Cancel button when isCancelConfirmed is true', () => {
    const items: ActionTimelineItem[] = [
      {
        id: 'meal-next-confirmed',
        faultEventId: null,
        kind: 'MEAL_FEED',
        category: 'MEAL',
        title: 'Próx. Trato (2/3)',
        subtitle: 'Cancelamento solicitado',
        minute: 780,
        status: 'SCHEDULED',
        reversible: true,
        canCancel: false,
        cancelAction: 'CANCEL_NEXT_MEAL',
        isCancelConfirmed: true,
      },
    ];

    render(<ActionTimelineCard runId="run-1" items={items} />);

    expect(screen.getByText('Cancelamento confirmado')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /cancelar/i })
    ).not.toBeInTheDocument();
  });

  it('renders WARNING semiotic styling and AlertTriangle icon when isHypoxiaWarning is true', () => {
    const items: ActionTimelineItem[] = [
      {
        id: 'meal-hypoxia',
        faultEventId: null,
        kind: 'MEAL_FEED',
        category: 'MEAL',
        title: 'Trato Alimentar (1/3)',
        subtitle: 'APLICADO ÀS 07h00 · Não ingerido (OD < 3,0 mg/L · sobra 1,20 kg)',
        minute: 420,
        status: 'APPLIED',
        reversible: false,
        canCancel: false,
        isHypoxiaWarning: true,
      },
    ];

    const { container } = render(
      <ActionTimelineCard runId="run-1" items={items} />
    );

    const listItem = container.querySelector('li');
    expect(listItem).toHaveClass('border-status-warning-fg/50');
    expect(listItem).toHaveClass('bg-status-warning-bg');
    expect(
      screen.getByText(
        'APLICADO ÀS 07h00 · Não ingerido (OD < 3,0 mg/L · sobra 1,20 kg)'
      )
    ).toBeInTheDocument();
    expect(
      listItem?.querySelector('svg.lucide-triangle-alert')
    ).toBeInTheDocument();
  });
});
