import { useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Lock,
  OctagonAlert,
} from 'lucide-react';
import { runsApi } from '../../../shared/api/runsApi';
import type { RunEvent, RunStatus } from '../../../shared/api/types';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { InputField } from '../../../shared/ui/InputField';
import { cn } from '../../../shared/ui/cn';

export interface InterventionPanelProps {
  runId: string;
  runStatus: RunStatus | null;
  events: RunEvent[];
}

type InterventionTab = 'aeration' | 'temp' | 'feed';

const TERMINAL_STATUSES = new Set<RunStatus>(['COMPLETED', 'STOPPED', 'FAILED']);

const TABS: Array<{ id: InterventionTab; label: string }> = [
  { id: 'aeration', label: 'Aeração' },
  { id: 'temp', label: 'Temp. (°C)' },
  { id: 'feed', label: 'Ração (kg)' },
];

function formatClock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}h${mins.toString().padStart(2, '0')}`;
}

function getLatestActiveAerationOff(events: RunEvent[]): RunEvent | null {
  let activeEvent: RunEvent | null = null;
  for (const event of events) {
    if (event.kind === 'AERATION_OFF' && event.status === 'APPLIED') {
      activeEvent = event;
    } else if (
      (event.action === 'RESTORE_AERATION' ||
        event.kind === 'RESTORE_AERATION') &&
      event.status === 'APPLIED'
    ) {
      activeEvent = null;
    }
  }
  return activeEvent;
}

function getLatestTempChange(events: RunEvent[]): RunEvent | null {
  let latest: RunEvent | null = null;
  for (const event of events) {
    if (event.kind === 'TEMP_CHANGE' && event.status === 'APPLIED') {
      latest = event;
    }
  }
  return latest;
}

export function InterventionPanel({
  runId,
  runStatus,
  events,
}: InterventionPanelProps) {
  const [activeTab, setActiveTab] = useState<InterventionTab>('aeration');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [targetTempCelsius, setTargetTempCelsius] = useState('');
  const [extraFeedKg, setExtraFeedKg] = useState('');

  const [durationError, setDurationError] = useState<string | undefined>();
  const [tempError, setTempError] = useState<string | undefined>();
  const [feedError, setFeedError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTerminal = runStatus === null || TERMINAL_STATUSES.has(runStatus);
  const activeAerationOff = getLatestActiveAerationOff(events);
  const latestTempChange = getLatestTempChange(events);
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

  async function handleApplyActiveTab() {
    if (activeTab === 'aeration') {
      await handleInjectAerationOff();
    } else if (activeTab === 'temp') {
      await handleInjectTempChange();
    } else {
      await handleInjectOverfeeding();
    }
  }

  const hasAnyEventState =
    Boolean(activeAerationOff) ||
    Boolean(latestTempChange) ||
    appliedOverfeedings.length > 0;

  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold text-text-primary">
        Falhas &amp; Intervenções
      </h2>

      <div className="space-y-3 rounded-lg border border-border-default bg-bg-subtle p-3">
        <p className="text-xs font-semibold text-text-primary">
          Injetar evento agora (valor configurável)
        </p>

        <div
          role="tablist"
          aria-label="Tipo de intervenção"
          className="grid grid-cols-3 gap-1 rounded-lg border border-border-default bg-bg-surface p-0.5"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  selected
                    ? 'bg-brand-primary text-white shadow-xs'
                    : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'aeration' && (
          <InputField
            label="Duração (min)"
            type="number"
            min={1}
            step={1}
            placeholder="Ex.: 45 min (ou manual)"
            value={durationMinutes}
            error={durationError}
            disabled={isTerminal || isSubmitting}
            onChange={(e) => {
              setDurationMinutes(e.target.value);
              if (durationError) setDurationError(undefined);
            }}
          />
        )}

        {activeTab === 'temp' && (
          <InputField
            label="Temperatura alvo (°C)"
            type="number"
            min={1}
            max={45}
            step={0.5}
            placeholder="Ex.: 31,5"
            value={targetTempCelsius}
            error={tempError}
            disabled={isTerminal || isSubmitting}
            onChange={(e) => {
              setTargetTempCelsius(e.target.value);
              if (tempError) setTempError(undefined);
            }}
          />
        )}

        {activeTab === 'feed' && (
          <InputField
            label="Ração extra (kg)"
            type="number"
            min={0.1}
            step={0.5}
            placeholder="Ex.: 2,5"
            value={extraFeedKg}
            error={feedError}
            disabled={isTerminal || isSubmitting}
            onChange={(e) => {
              setExtraFeedKg(e.target.value);
              if (feedError) setFeedError(undefined);
            }}
          />
        )}

        <Button
          variant="primary"
          size="sm"
          className="w-full"
          disabled={isTerminal || isSubmitting}
          onClick={handleApplyActiveTab}
        >
          Aplicar agora
        </Button>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold text-text-secondary">
          Estado dos eventos (física real)
        </h3>

        {!hasAnyEventState && (
          <p className="rounded-lg border border-border-default bg-bg-subtle p-3 text-xs text-text-muted">
            Nenhum evento aplicado até o momento.
          </p>
        )}

        {activeAerationOff && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-status-critical-fg/40 bg-status-critical-bg p-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-status-critical-fg">
                <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                <span className="truncate">
                  Aeração desligada ({formatClock(activeAerationOff.simulatedMinute)})
                </span>
              </div>
              <p className="text-xs text-status-critical-fg">
                Duração:{' '}
                {typeof activeAerationOff.details.durationMinutes === 'number'
                  ? `${activeAerationOff.details.durationMinutes} min`
                  : 'manual'}
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              className="shrink-0"
              disabled={isTerminal || isSubmitting}
              onClick={handleRestoreAeration}
            >
              Religar aeração
            </Button>
          </div>
        )}

        {latestTempChange && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-status-warning-fg/40 bg-status-warning-bg p-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-status-warning-fg">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                <span className="truncate">
                  Alvo térmico:{' '}
                  {typeof latestTempChange.details.targetTempCelsius === 'number'
                    ? `${latestTempChange.details.targetTempCelsius} °C`
                    : 'ajustado'}
                </span>
              </div>
              <p className="text-xs text-status-warning-fg">
                Ajustada às {formatClock(latestTempChange.simulatedMinute)}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              disabled={isTerminal || isSubmitting}
              onClick={() => setActiveTab('temp')}
            >
              Ajustar °C
            </Button>
          </div>
        )}

        {appliedOverfeedings.map((ev) => {
          const extraKg =
            typeof ev.details.extraFeedKg === 'number'
              ? ev.details.extraFeedKg
              : null;
          return (
            <div
              key={ev.eventId || ev.id}
              className="flex items-start gap-2 rounded-lg border border-border-default bg-bg-subtle p-3 text-xs"
            >
              <Lock
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted"
                aria-hidden={true}
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-text-primary">
                  Superalimentação
                  {extraKg !== null ? ` (+${extraKg} kg)` : ''}
                </p>
                <p className="text-text-muted">
                  Lançada às {formatClock(ev.simulatedMinute)} · Irreversível
                </p>
              </div>
            </div>
          );
        })}
      </div>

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
