import { useState } from 'react';
import { FastForward, Pause, Play, Square } from 'lucide-react';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunStatus } from '../../../shared/api/types';
import { Button } from '../../../shared/ui/Button';
import { Dialog } from '../../../shared/ui/Dialog';

export type ControlAction =
  | 'PAUSE'
  | 'RESUME'
  | 'SET_SPEED'
  | 'FAST_FORWARD'
  | 'STOP';

export interface TemporalControlsProps {
  runId: string;
  status: RunStatus | null;
  speedMultiplier: number;
  onControlSuccess?: (action: ControlAction, nextSpeed?: number) => void;
}

const SPEED_OPTIONS = [1, 2, 5, 10] as const;
const TERMINAL_STATUSES = new Set<RunStatus>(['COMPLETED', 'STOPPED', 'FAILED']);

export function TemporalControls({
  runId,
  status,
  speedMultiplier,
  onControlSuccess,
}: TemporalControlsProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);

  const isTerminal = status === null || TERMINAL_STATUSES.has(status);
  const isPaused = status === 'PAUSED';

  async function sendControl(
    action: 'PAUSE' | 'RESUME' | 'SET_SPEED' | 'FAST_FORWARD' | 'STOP',
    nextSpeed?: number
  ) {
    setControlError(null);
    setIsSubmitting(true);
    try {
      await runsApi.control(runId, {
        action,
        ...(nextSpeed !== undefined ? { speedMultiplier: nextSpeed } : {}),
      });
      onControlSuccess?.(action, nextSpeed);
    } catch (err) {
      setControlError(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar o comando de controle.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 lg:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={isTerminal || isSubmitting}
          onClick={() => sendControl(isPaused ? 'RESUME' : 'PAUSE')}
        >
          {isPaused ? (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Retomar</span>
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Pausar</span>
            </>
          )}
        </Button>

        <div
          className="inline-flex items-center rounded-lg border border-border-default bg-bg-subtle p-0.5"
          role="group"
          aria-label="Velocidade da simulação"
        >
          {SPEED_OPTIONS.map((speed) => {
            const active = speedMultiplier === speed;
            return (
              <Button
                key={speed}
                variant={active ? 'primary' : 'ghost'}
                size="sm"
                className="px-2.5 py-1 text-xs"
                disabled={isTerminal || isSubmitting}
                aria-pressed={active}
                onClick={() => sendControl('SET_SPEED', speed)}
              >
                {speed}x
              </Button>
            );
          })}
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={isTerminal || isSubmitting}
          onClick={() => sendControl('FAST_FORWARD')}
        >
          <FastForward className="h-3.5 w-3.5" aria-hidden={true} />
          <span>Avançar até o fim</span>
        </Button>

        <Button
          variant="danger"
          size="sm"
          disabled={isTerminal || isSubmitting}
          onClick={() => setStopDialogOpen(true)}
        >
          <Square className="h-3.5 w-3.5" aria-hidden={true} />
          <span>Parar agora</span>
        </Button>
      </div>

      <span className="text-xs text-text-muted">
        Base 1x = 10 min simulados/s
      </span>

      {controlError && (
        <p role="alert" className="text-xs font-medium text-status-critical-fg">
          {controlError}
        </p>
      )}

      <Dialog
        open={stopDialogOpen}
        onOpenChange={setStopDialogOpen}
        title="Encerrar simulação agora?"
        description="A execução será interrompida no minuto simulado atual e os dados coletados até o momento serão consolidados."
      >
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setStopDialogOpen(false)}
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={isSubmitting}
            onClick={async () => {
              await sendControl('STOP');
              setStopDialogOpen(false);
            }}
          >
            Confirmar parada
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
