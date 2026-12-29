import { useState } from 'react';
import { Flame, Lock, Power, Thermometer, Utensils } from 'lucide-react';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunEvent, RunStatus } from '../../../shared/api/types';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { InputField } from '../../../shared/ui/InputField';

export interface InterventionPanelProps {
  runId: string;
  runStatus: RunStatus | null;
  events: RunEvent[];
}

const TERMINAL_STATUSES = new Set<RunStatus>(['COMPLETED', 'STOPPED', 'FAILED']);

function isAerationCurrentlyOff(events: RunEvent[]): boolean {
  let aerationOff = false;
  for (const event of events) {
    if (event.kind === 'AERATION_OFF' && event.status === 'APPLIED') {
      aerationOff = true;
    } else if (
      (event.action === 'RESTORE_AERATION' || event.kind === 'RESTORE_AERATION') &&
      event.status === 'APPLIED'
    ) {
      aerationOff = false;
    }
  }
  return aerationOff;
}

export function InterventionPanel({
  runId,
  runStatus,
  events,
}: InterventionPanelProps) {
  const [durationMinutes, setDurationMinutes] = useState('');
  const [targetTempCelsius, setTargetTempCelsius] = useState('');
  const [extraFeedKg, setExtraFeedKg] = useState('');

  const [durationError, setDurationError] = useState<string | undefined>();
  const [tempError, setTempError] = useState<string | undefined>();
  const [feedError, setFeedError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTerminal = runStatus === null || TERMINAL_STATUSES.has(runStatus);
  const aerationOffActive = isAerationCurrentlyOff(events);
  const appliedOverfeedings = events.filter(
    (ev) => ev.kind === 'OVERFEEDING' && ev.status === 'APPLIED'
  );

  async function handleInjectAerationOff() {
    setSubmitError(null);
    const parsed = Number(durationMinutes);
    if (!durationMinutes.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setDurationError('Informe uma duração positiva em minutos.');
      return;
    }
    setDurationError(undefined);
    setIsSubmitting(true);
    try {
      await runsApi.intervene(runId, {
        action: 'INJECT',
        eventType: 'AERATION_OFF',
        params: { durationMinutes: parsed },
      });
      setDurationMinutes('');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Erro ao desligar aeração.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRestoreAeration() {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await runsApi.intervene(runId, {
        action: 'RESTORE_AERATION',
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Erro ao religar aeração.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleInjectTempChange() {
    setSubmitError(null);
    const parsed = Number(targetTempCelsius);
    if (
      !targetTempCelsius.trim() ||
      !Number.isFinite(parsed) ||
      parsed <= 0 ||
      parsed > 45
    ) {
      setTempError('Informe uma temperatura válida entre 1 e 45 °C.');
      return;
    }
    setTempError(undefined);
    setIsSubmitting(true);
    try {
      await runsApi.intervene(runId, {
        action: 'INJECT',
        eventType: 'TEMP_CHANGE',
        params: { targetTempCelsius: parsed },
      });
      setTargetTempCelsius('');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Erro ao alterar temperatura.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleInjectOverfeeding() {
    setSubmitError(null);
    const parsed = Number(extraFeedKg);
    if (!extraFeedKg.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setFeedError('Informe uma quantidade positiva de ração em kg.');
      return;
    }
    setFeedError(undefined);
    setIsSubmitting(true);
    try {
      await runsApi.intervene(runId, {
        action: 'INJECT',
        eventType: 'OVERFEEDING',
        params: { extraFeedKg: parsed },
      });
      setExtraFeedKg('');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Erro ao lançar superalimentação.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-text-primary">
          Intervenções no Tanque
        </h2>
        <p className="text-xs text-text-secondary">
          Injete falhas ou ações corretivas em tempo real. Todos os parâmetros
          devem ser informados explicitamente.
        </p>
      </div>

      {aerationOffActive && (
        <div className="rounded-lg border border-status-critical-fg/30 bg-status-critical-bg p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-status-critical-fg">
            <Power className="h-4 w-4" aria-hidden={true} />
            <span>Aeração desligada no momento</span>
          </div>
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            disabled={isTerminal || isSubmitting}
            onClick={handleRestoreAeration}
          >
            Religar aeração
          </Button>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-2 rounded-lg border border-border-default p-3">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <Power className="h-4 w-4 text-status-critical-fg" aria-hidden={true} />
            <span>Falha de Aeração</span>
          </div>
          <InputField
            label="Duração da falha (min)"
            type="number"
            min={1}
            step={1}
            placeholder="Ex.: 30"
            value={durationMinutes}
            error={durationError}
            disabled={isTerminal || isSubmitting}
            onChange={(e) => {
              setDurationMinutes(e.target.value);
              if (durationError) setDurationError(undefined);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            disabled={isTerminal || isSubmitting}
            onClick={handleInjectAerationOff}
          >
            Desligar aeração
          </Button>
        </div>

        <div className="space-y-2 rounded-lg border border-border-default p-3">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <Thermometer className="h-4 w-4 text-status-warning-fg" aria-hidden={true} />
            <span>Alteração Térmica</span>
          </div>
          <InputField
            label="Temperatura alvo (°C)"
            type="number"
            min={1}
            max={45}
            step={0.5}
            placeholder="Ex.: 32"
            value={targetTempCelsius}
            error={tempError}
            disabled={isTerminal || isSubmitting}
            onChange={(e) => {
              setTargetTempCelsius(e.target.value);
              if (tempError) setTempError(undefined);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            disabled={isTerminal || isSubmitting}
            onClick={handleInjectTempChange}
          >
            Alterar temperatura
          </Button>
        </div>

        <div className="space-y-2 rounded-lg border border-border-default p-3">
          <div className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <Utensils className="h-4 w-4 text-status-warning-fg" aria-hidden={true} />
            <span>Superalimentação</span>
          </div>
          <InputField
            label="Ração extra (kg)"
            type="number"
            min={0.1}
            step={0.5}
            placeholder="Ex.: 5"
            value={extraFeedKg}
            error={feedError}
            disabled={isTerminal || isSubmitting}
            onChange={(e) => {
              setExtraFeedKg(e.target.value);
              if (feedError) setFeedError(undefined);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            disabled={isTerminal || isSubmitting}
            onClick={handleInjectOverfeeding}
          >
            Lançar superalimentação
          </Button>
        </div>
      </div>

      {appliedOverfeedings.length > 0 && (
        <div className="space-y-2 border-t border-border-default pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Eventos executados no tanque
          </h3>
          <ul className="space-y-2">
            {appliedOverfeedings.map((ev) => (
              <li
                key={ev.eventId || ev.id}
                className="flex items-start gap-2 rounded-lg border border-status-warning-fg/30 bg-status-warning-bg p-2.5 text-xs text-status-warning-fg"
              >
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                <div>
                  <p className="font-medium">
                    Superalimentação (min {ev.simulatedMinute}) — Irreversível
                  </p>
                  <p className="text-text-secondary">
                    Ração lançada na água não pode ser removida.
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-status-critical-fg/30 bg-status-critical-bg p-2.5 text-xs font-medium text-status-critical-fg"
        >
          <Flame className="h-4 w-4 shrink-0" aria-hidden={true} />
          <span>{submitError}</span>
        </div>
      )}
    </Card>
  );
}
