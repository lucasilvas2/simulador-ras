import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Zap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import type { PresetResponse } from '../../../shared/api/types';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { InputField } from '../../../shared/ui/InputField';
import { PageShell } from '../../../shared/ui/PageShell';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import { calculateProjectedDensityKgM3, validateRunInput } from '../validation';

const DEFAULT_TANK_VOLUME_M3 = 10;

const DURATION_PRESETS = [
  { label: '6 horas', minutes: 360 },
  { label: '12 horas', minutes: 720 },
  { label: '24 horas', minutes: 1440 },
  { label: '7 dias', minutes: 10080 },
] as const;

const FAULT_LABELS: Record<string, string> = {
  AERATION_OFF: 'Queda de Energia (Aerador e Bombas)',
  THERMAL_SHIFT: 'Alteração Térmica',
  OVERFEEDING: 'Superalimentação',
};

const FAULT_SHORT_LABELS: Record<string, string> = {
  AERATION_OFF: 'Parada total',
  THERMAL_SHIFT: 'Desvio térmico',
  OVERFEEDING: 'Sobrecarga',
};

function formatFaultType(type: string): string {
  return FAULT_LABELS[type] ?? type;
}

function formatPresetFaultSummary(preset: PresetResponse): string {
  if (preset.scheduledFaults.length === 0) {
    return 'Operação nominal';
  }
  const firstType = preset.scheduledFaults[0].type;
  return FAULT_SHORT_LABELS[firstType] ?? formatFaultType(firstType);
}

function formatMinuteAsClock(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  return `${String(hours).padStart(2, '0')}h${String(minutes).padStart(2, '0')}`;
}

function formatEstimatedRealTime(simulatedMinutes: number): string {
  if (!Number.isFinite(simulatedMinutes) || simulatedMinutes <= 0) {
    return '0s';
  }
  const totalSeconds = Math.max(1, Math.round(simulatedMinutes / 10));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return secs > 0 ? `${mins} min ${secs}s` : `${mins} min`;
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
  const [simulationName, setSimulationName] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});

  const selectedPreset: PresetResponse | undefined =
    presets?.find((p) => p.id === selectedId) ?? presets?.[0];

  const effectiveDuration =
    customDuration ?? selectedPreset?.durationSimulatedMinutes ?? 720;

  const durationHours = Number.isFinite(effectiveDuration)
    ? Number((effectiveDuration / 60).toFixed(2))
    : '';

  const createRunMutation = useMutation({
    mutationFn: () => {
      if (!selectedPreset) {
        throw new Error('Selecione um cenário antes de iniciar.');
      }
      return runsApi.createRun({
        name: simulationName.trim() || null,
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

  function handleHoursInputChange(rawValue: string) {
    if (rawValue.trim() === '') {
      setCustomDuration(0);
      setValidationErrors({});
      return;
    }
    const hours = Number(rawValue);
    handleDurationChange(Number.isFinite(hours) ? Math.round(hours * 60) : 0);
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

  const selectedDensity = selectedPreset
    ? calculateProjectedDensityKgM3(
        selectedPreset.batchConfig.fishCount,
        selectedPreset.batchConfig.initialAvgWeightGrams,
        DEFAULT_TANK_VOLUME_M3
      )
    : 0;

  return (
    <PageShell>
      <div className="space-y-6">
        <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-default bg-bg-subtle px-3 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Início</span>
            </Link>

            <div className="space-y-0.5">
              <h1 className="text-lg font-semibold tracking-tight text-text-primary">
                Qual situação você quer testar agora?
              </h1>
              <p className="text-xs text-text-secondary">
                Escolha uma hipótese pronta ou personalize os parâmetros no assistente.
              </p>
            </div>
          </div>

          <span className="inline-flex h-8 items-center rounded-lg border border-border-default bg-bg-subtle px-3 text-xs font-medium text-text-secondary">
            Modo: Cenários Prontos
          </span>
        </Card>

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
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[54fr_46fr]">
            <Card className="space-y-4">
              <h2 className="text-base font-semibold text-text-primary">
                Hipóteses Prontas (&quot;E se...&quot;)
              </h2>

              <section
                aria-label="Lista de cenários prontos"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                {presets.map((preset) => {
                  const isSelected = preset.id === selectedPreset.id;
                  const densityKgM3 = calculateProjectedDensityKgM3(
                    preset.batchConfig.fishCount,
                    preset.batchConfig.initialAvgWeightGrams,
                    DEFAULT_TANK_VOLUME_M3
                  );

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                        isSelected
                          ? 'border-brand-primary bg-brand-subtle shadow-xs'
                          : 'border-border-default bg-bg-surface hover:border-border-strong hover:bg-bg-subtle/60'
                      }`}
                    >
                      <div className="space-y-2">
                        <h3 className="text-sm font-semibold text-text-primary">
                          {preset.name}
                        </h3>
                        <p className="text-xs leading-relaxed text-text-secondary">
                          {preset.description}
                        </p>
                      </div>

                      <p className="mt-4 font-mono text-xs text-brand-primary">
                        {densityKgM3.toFixed(0)} kg/m³ · {preset.batchConfig.waterTempCelsius} °C ·{' '}
                        {formatPresetFaultSummary(preset)}
                      </p>
                    </button>
                  );
                })}
              </section>
            </Card>

            <aside>
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-text-primary">
                    {selectedPreset.name}
                  </h2>
                  <StatusBadge
                    status={
                      selectedPreset.scheduledFaults.length > 0
                        ? 'WARNING'
                        : 'STABLE'
                    }
                    label={
                      selectedPreset.scheduledFaults.length > 0
                        ? 'Com falha programada'
                        : 'Estável'
                    }
                  />
                </div>

                <div className="space-y-1 rounded-lg border border-border-default bg-bg-subtle p-3.5 text-xs text-text-secondary">
                  <p>
                    Tanque: {DEFAULT_TANK_VOLUME_M3} m³ ·{' '}
                    {selectedPreset.batchConfig.fishCount} tilápias (
                    {selectedPreset.batchConfig.initialAvgWeightGrams} g) · Densidade{' '}
                    {selectedDensity.toFixed(1).replace('.', ',')} kg/m³
                  </p>
                  <p>
                    Água e Manejo:{' '}
                    {selectedPreset.batchConfig.waterTempCelsius
                      .toFixed(1)
                      .replace('.', ',')}{' '}
                    °C · Ração{' '}
                    {selectedPreset.batchConfig.dailyFeedRatePercent
                      .toFixed(1)
                      .replace('.', ',')}
                    %/dia
                  </p>
                </div>

                {selectedPreset.scheduledFaults.length === 0 ? (
                  <div className="rounded-lg border border-border-default bg-bg-surface px-3.5 py-3 text-xs text-text-secondary">
                    Nenhuma falha programada neste cenário.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {selectedPreset.scheduledFaults.map((fault, idx) => (
                      <li
                        key={`${fault.type}-${idx}`}
                        className="flex items-start gap-3 rounded-lg border border-border-default bg-bg-surface px-3.5 py-3"
                      >
                        <Zap
                          className="mt-0.5 h-4 w-4 shrink-0 text-status-warning-fg"
                          aria-hidden={true}
                        />
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-text-primary">
                            {formatFaultType(fault.type)}
                          </p>
                          <p className="font-mono text-xs text-text-muted">
                            Ocorre em {formatMinuteAsClock(fault.startMinute)} · Duração:{' '}
                            {fault.durationMinutes ?? '—'} min
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="space-y-3 rounded-lg border border-border-default bg-bg-surface p-4">
                  <InputField
                    label="Nome da simulação (opcional)"
                    placeholder="Ex.: Teste Aeração 50% (se vazio, gera nome automático)"
                    maxLength={120}
                    value={simulationName}
                    onChange={(e) => setSimulationName(e.target.value)}
                  />

                  <InputField
                    label="Tempo total da simulação"
                    type="number"
                    min={0.1}
                    step="any"
                    suffix="horas"
                    value={durationHours}
                    onChange={(e) => handleHoursInputChange(e.target.value)}
                    error={validationErrors.durationSimulatedMinutes}
                  />

                  <p className="text-xs text-text-muted">
                    Tempo real estimado: ≈ {formatEstimatedRealTime(effectiveDuration)}{' '}
                    (1s = 10 min simulados)
                  </p>

                  <div className="flex flex-wrap gap-2">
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

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <Link
                    to="/configurar"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-bg-surface px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-subtle"
                  >
                    <span>Personalizar no assistente</span>
                    <ArrowRight className="h-4 w-4" aria-hidden={true} />
                  </Link>

                  <Button
                    onClick={handleStartRun}
                    disabled={createRunMutation.isPending}
                  >
                    {createRunMutation.isPending
                      ? 'Iniciando simulação...'
                      : 'Iniciar Simulação'}
                  </Button>
                </div>
              </Card>
            </aside>
          </div>
        )}
      </div>
    </PageShell>
  );
}
