import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Clock, Play, SlidersHorizontal, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import type { PresetResponse } from '../../../shared/api/types';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { HelpTooltip } from '../../../shared/ui/HelpTooltip';
import { InputField } from '../../../shared/ui/InputField';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { validateRunInput } from '../validation';

const DURATION_PRESETS = [
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '4h', minutes: 240 },
] as const;

const FAULT_LABELS: Record<string, string> = {
  AERATION_OFF: 'Desligamento de aeração',
  THERMAL_SHIFT: 'Alteração térmica',
  OVERFEEDING: 'Superalimentação',
};

function formatFaultType(type: string): string {
  return FAULT_LABELS[type] ?? type;
}

export function PresetsPage() {
  const navigate = useNavigate();

  const {
    data: presets,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['presets'],
    queryFn: () => runsApi.listPresets(),
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [customDuration, setCustomDuration] = useState<number | null>(null);
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});

  const selectedPreset: PresetResponse | undefined =
    presets?.find((p) => p.id === selectedId) ?? presets?.[0];

  const effectiveDuration =
    customDuration ?? selectedPreset?.durationSimulatedMinutes ?? 60;

  const createRunMutation = useMutation({
    mutationFn: () => {
      if (!selectedPreset) {
        throw new Error('Selecione um cenário antes de iniciar.');
      }
      return runsApi.createRun({
        presetId: selectedPreset.id,
        durationSimulatedMinutes: effectiveDuration,
      });
    },
    onSuccess: (response) => {
      navigate(`/runs/${response.runId}`);
    },
  });

  function handleSelectPreset(preset: PresetResponse) {
    setSelectedId(preset.id);
    setCustomDuration(preset.durationSimulatedMinutes);
    setValidationErrors({});
    createRunMutation.reset();
  }

  function handleDurationChange(minutes: number) {
    setCustomDuration(minutes);
    setValidationErrors({});
  }

  function handleStartRun() {
    if (!selectedPreset) {
      return;
    }

    const result = validateRunInput({
      durationSimulatedMinutes: effectiveDuration,
      batch: selectedPreset.batchConfig,
      scheduledFaults: selectedPreset.scheduledFaults,
    });

    if (!result.valid) {
      setValidationErrors(result.errors);
      return;
    }

    setValidationErrors({});
    createRunMutation.mutate();
  }

  const faultErrorMessages = Object.entries(validationErrors)
    .filter(([key]) => key.startsWith('scheduledFaults.'))
    .map(([, msg]) => msg);

  return (
    <PageShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-brand-primary"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden={true} />
              <span>Voltar ao início</span>
            </Link>
            <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
              Cenários Prontos
            </h1>
            <p className="text-sm text-text-secondary">
              Escolha uma hipótese operacional pré-configurada e ajuste a duração
              simulada antes de iniciar.
            </p>
          </div>

          <Link
            to="/configurar"
            className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-bg-subtle"
          >
            <SlidersHorizontal className="h-4 w-4 text-brand-primary" aria-hidden={true} />
            <span>Configurar manualmente</span>
          </Link>
        </div>

        {isLoading && (
          <Card variant="subtle" className="py-12 text-center text-sm text-text-secondary">
            Carregando cenários disponíveis...
          </Card>
        )}

        {isError && (
          <Card className="border-status-critical-fg/30 bg-status-critical-bg">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium text-status-critical-fg">
                Não foi possível carregar os cenários:{' '}
                {error instanceof Error ? error.message : 'erro inesperado.'}
              </p>
              <StatusBadge status="CRITICAL" label="Falha ao carregar" />
            </div>
          </Card>
        )}

        {presets && presets.length > 0 && selectedPreset && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section
              aria-label="Lista de cenários prontos"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7"
            >
              {presets.map((preset) => {
                const isSelected = preset.id === selectedPreset.id;
                const hasFaults = preset.scheduledFaults.length > 0;

                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectPreset(preset)}
                    className={`flex flex-col justify-between rounded-xl border p-5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                      isSelected
                        ? 'border-brand-primary bg-brand-subtle shadow-xs'
                        : 'border-border-default bg-bg-surface hover:border-border-strong hover:bg-bg-subtle/60'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-base font-semibold text-text-primary">
                          {preset.name}
                        </h2>
                        <StatusBadge
                          status={hasFaults ? 'WARNING' : 'STABLE'}
                          label={hasFaults ? 'Com falha' : 'Nominal'}
                        />
                      </div>
                      <p className="text-sm leading-relaxed text-text-secondary">
                        {preset.description}
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border-default pt-3 text-xs text-text-muted">
                      <span className="font-mono">
                        {preset.batchConfig.fishCount} peixes
                      </span>
                      <span>·</span>
                      <span className="font-mono">
                        {preset.batchConfig.waterTempCelsius} °C
                      </span>
                      <span>·</span>
                      <span className="font-mono">
                        {preset.durationSimulatedMinutes} min padrão
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>

            <aside className="lg:col-span-5">
              <Card className="space-y-5">
                <div className="space-y-1 border-b border-border-default pb-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-text-muted">
                      Resumo do cenário
                    </span>
                    <StatusBadge
                      status={
                        selectedPreset.scheduledFaults.length > 0
                          ? 'WARNING'
                          : 'STABLE'
                      }
                      label={
                        selectedPreset.scheduledFaults.length > 0
                          ? 'Com falha programada'
                          : 'Operação nominal'
                      }
                    />
                  </div>
                  <h2 className="text-lg font-semibold text-text-primary">
                    {selectedPreset.name}
                  </h2>
                  <p className="text-sm text-text-secondary">
                    {selectedPreset.description}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-bg-subtle p-3">
                    <dt className="text-xs text-text-muted">Lote inicial</dt>
                    <dd className="mt-0.5 font-mono font-medium text-text-primary">
                      {selectedPreset.batchConfig.fishCount} peixes (
                      {selectedPreset.batchConfig.initialAvgWeightGrams} g)
                    </dd>
                  </div>
                  <div className="rounded-lg bg-bg-subtle p-3">
                    <dt className="text-xs text-text-muted">Água (Temp / pH)</dt>
                    <dd className="mt-0.5 font-mono font-medium text-text-primary">
                      {selectedPreset.batchConfig.waterTempCelsius} °C · pH{' '}
                      {selectedPreset.batchConfig.ph}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-bg-subtle p-3">
                    <dt className="text-xs text-text-muted">Arraçoamento</dt>
                    <dd className="mt-0.5 font-mono font-medium text-text-primary">
                      {selectedPreset.batchConfig.dailyFeedRatePercent}% PV/dia
                    </dd>
                  </div>
                  <div className="rounded-lg bg-bg-subtle p-3">
                    <dt className="text-xs text-text-muted">Tanque padrão</dt>
                    <dd className="mt-0.5 font-mono font-medium text-text-primary">
                      {selectedPreset.defaultTankId}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <Zap className="h-4 w-4 text-status-warning-fg" aria-hidden={true} />
                    <span>Falhas programadas</span>
                  </div>
                  {selectedPreset.scheduledFaults.length === 0 ? (
                    <p className="rounded-lg border border-border-default bg-bg-subtle px-3 py-2 text-xs text-text-secondary">
                      Nenhuma falha programada neste cenário.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedPreset.scheduledFaults.map((fault, idx) => (
                        <li
                          key={`${fault.type}-${idx}`}
                          className="flex items-center justify-between rounded-lg border border-status-warning-fg/20 bg-status-warning-bg px-3 py-2 text-xs text-status-warning-fg"
                        >
                          <span className="font-medium">
                            {formatFaultType(fault.type)}
                          </span>
                          <span className="font-mono">
                            t = {fault.startMinute} min
                            {fault.durationMinutes
                              ? ` (${fault.durationMinutes} min)`
                              : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-3 border-t border-border-default pt-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-brand-primary" aria-hidden={true} />
                      <span className="text-sm font-medium text-text-primary">
                        Duração simulada
                      </span>
                      <HelpTooltip text="Define quantos minutos simulados serão executados no tanque. Falhas programadas precisam iniciar antes do término." />
                    </div>
                    <span className="font-mono text-xs text-text-muted">
                      {effectiveDuration} min
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {DURATION_PRESETS.map((opt) => (
                      <Button
                        key={opt.minutes}
                        variant={
                          effectiveDuration === opt.minutes
                            ? 'primary'
                            : 'secondary'
                        }
                        size="sm"
                        onClick={() => handleDurationChange(opt.minutes)}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>

                  <InputField
                    label="Duração manual (minutos)"
                    type="number"
                    min={1}
                    value={Number.isFinite(effectiveDuration) ? effectiveDuration : ''}
                    onChange={(e) =>
                      handleDurationChange(Number(e.target.value))
                    }
                    error={validationErrors.durationSimulatedMinutes}
                  />
                </div>

                {faultErrorMessages.length > 0 && (
                  <div
                    role="alert"
                    className="rounded-lg border border-status-critical-fg/30 bg-status-critical-bg p-3 text-xs font-medium text-status-critical-fg"
                  >
                    {faultErrorMessages[0]}
                  </div>
                )}

                {createRunMutation.isError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-status-critical-fg/30 bg-status-critical-bg p-3 text-xs font-medium text-status-critical-fg"
                  >
                    {createRunMutation.error instanceof Error
                      ? createRunMutation.error.message
                      : 'Não foi possível iniciar a simulação.'}
                  </div>
                )}

                <Button
                  className="w-full"
                  onClick={handleStartRun}
                  disabled={createRunMutation.isPending}
                >
                  <Play className="h-4 w-4" aria-hidden={true} />
                  <span>
                    {createRunMutation.isPending
                      ? 'Iniciando simulação...'
                      : 'Iniciar simulação'}
                  </span>
                </Button>
              </Card>
            </aside>
          </div>
        )}
      </div>
    </PageShell>
  );
}
