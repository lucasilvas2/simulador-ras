import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { runsApi } from '../../../shared/api/runsApi';
import type {
  BatchConfig,
  ScheduledFault,
  TankResponse,
} from '../../../shared/api/types';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { HelpTooltip } from '../../../shared/ui/HelpTooltip';
import { InputField } from '../../../shared/ui/InputField';
import { PageShell } from '../../../shared/ui/PageShell';
import { SelectField } from '../../../shared/ui/SelectField';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import {
  calculateProjectedDensityKgM3,
  classifyProjectedDensity,
  validateRunInput,
} from '../validation';

const STEPS = [
  { id: 1, label: '1. Tanque e Peixes' },
  { id: 2, label: '2. Manejo e Duração' },
  { id: 3, label: '3. Falhas e Revisão' },
] as const;

const DURATION_PRESETS = [
  { label: '6 horas', minutes: 360 },
  { label: '12 horas', minutes: 720 },
  { label: '24 horas', minutes: 1440 },
  { label: '7 dias', minutes: 10080 },
] as const;

const SPEED_OPTIONS = [1, 2, 5, 10] as const;

const FAULT_OPTIONS = [
  { value: 'AERATION_OFF', label: 'Desligamento de aeração' },
  { value: 'THERMAL_SHIFT', label: 'Alteração térmica' },
  { value: 'OVERFEEDING', label: 'Superalimentação' },
];

const DEFAULT_BATCH: BatchConfig = {
  fishCount: 1000,
  initialAvgWeightGrams: 600,
  waterTempCelsius: 27,
  ph: 7.2,
  alkalinityMgLCaCO3: 100,
  dailyFeedRatePercent: 3.0,
  feedMealsPerDay: 4,
  proteinPercent: 32,
};

function FieldLabelWithHelp({
  label,
  helpText,
}: {
  label: string;
  helpText: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <HelpTooltip text={helpText} />
    </div>
  );
}

export function WizardPage() {
  const navigate = useNavigate();

  const {
    data: tanks,
    isLoading: isLoadingTanks,
    isError: isTanksError,
    error: tanksError,
  } = useQuery({
    queryKey: ['tanks'],
    queryFn: () => runsApi.listTanks(),
  });

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedTankId, setSelectedTankId] = useState<string>('');
  const [batch, setBatch] = useState<BatchConfig>(DEFAULT_BATCH);
  const [durationMinutes, setDurationMinutes] = useState<number>(720);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [scheduledFaults, setScheduledFaults] = useState<ScheduledFault[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const selectedTank: TankResponse | undefined =
    tanks?.find((t) => t.id === selectedTankId) ?? tanks?.[0];

  const projectedDensity = selectedTank
    ? calculateProjectedDensityKgM3(
        batch.fishCount,
        batch.initialAvgWeightGrams,
        selectedTank.volumeM3
      )
    : 0;

  const densityStatus = selectedTank
    ? classifyProjectedDensity(projectedDensity, selectedTank.maxDensityKgM3)
    : 'STABLE';

  const densityBadgeLabel =
    densityStatus === 'CRITICAL'
      ? 'Acima da capacidade'
      : densityStatus === 'WARNING'
        ? 'Próxima do limite'
        : 'Estável';

  const durationHours = Number.isFinite(durationMinutes)
    ? Number((durationMinutes / 60).toFixed(2))
    : '';

  const createRunMutation = useMutation({
    mutationFn: () => {
      if (!selectedTank) {
        throw new Error('Selecione um tanque antes de iniciar.');
      }
      return runsApi.createRun({
        tankId: selectedTank.id,
        batch,
        durationSimulatedMinutes: durationMinutes,
        initialSpeedMultiplier: speedMultiplier,
        scheduledFaults,
      });
    },
    onSuccess: (response) => {
      navigate(`/runs/${response.runId}`);
    },
  });

  function updateBatchField<K extends keyof BatchConfig>(
    key: K,
    value: number
  ) {
    setBatch((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleHoursInputChange(rawValue: string) {
    if (rawValue.trim() === '') {
      setDurationMinutes(0);
      setErrors({});
      return;
    }
    const hours = Number(rawValue);
    setDurationMinutes(Number.isFinite(hours) ? Math.round(hours * 60) : 0);
    setErrors({});
  }

  function validateStep(currentStep: 1 | 2 | 3): boolean {
    const result = validateRunInput({
      durationSimulatedMinutes: durationMinutes,
      batch,
      scheduledFaults,
    });

    const stepFields: Record<1 | 2 | 3, string[]> = {
      1: ['fishCount', 'initialAvgWeightGrams'],
      2: [
        'waterTempCelsius',
        'ph',
        'alkalinityMgLCaCO3',
        'dailyFeedRatePercent',
        'feedMealsPerDay',
        'proteinPercent',
        'durationSimulatedMinutes',
      ],
      3: ['durationSimulatedMinutes'],
    };

    const relevantErrors: Record<string, string> = {};
    for (const [key, msg] of Object.entries(result.errors)) {
      if (
        stepFields[currentStep].includes(key) ||
        (currentStep === 3 && key.startsWith('scheduledFaults.'))
      ) {
        relevantErrors[key] = msg;
      }
    }

    setErrors(relevantErrors);
    return Object.keys(relevantErrors).length === 0;
  }

  function handleNextStep() {
    if (!validateStep(step)) {
      return;
    }
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
  }

  function handleAddFault() {
    const defaultStart = Math.max(10, Math.floor(durationMinutes / 3));
    setScheduledFaults((prev) => [
      ...prev,
      {
        type: 'AERATION_OFF',
        startMinute: Math.min(defaultStart, Math.max(0, durationMinutes - 1)),
        durationMinutes: 20,
      },
    ]);
  }

  function handleUpdateFault(
    index: number,
    patch: Partial<ScheduledFault>
  ) {
    setScheduledFaults((prev) =>
      prev.map((fault, i) => (i === index ? { ...fault, ...patch } : fault))
    );
    setErrors({});
  }

  function handleRemoveFault(index: number) {
    setScheduledFaults((prev) => prev.filter((_, i) => i !== index));
    setErrors({});
  }

  function handleSubmit() {
    const result = validateRunInput({
      durationSimulatedMinutes: durationMinutes,
      batch,
      scheduledFaults,
    });
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    createRunMutation.mutate();
  }

  return (
    <PageShell>
      <div className="space-y-6">
        <Card className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-default bg-bg-subtle px-3 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" aria-hidden={true} />
              <span>Sair</span>
            </Link>

            <h1 className="text-base font-semibold tracking-tight text-text-primary">
              Monte seu cenário personalizado
            </h1>
          </div>

          <nav aria-label="Etapas da configuração">
            <ol className="flex flex-wrap items-center gap-2">
              {STEPS.map((item) => {
                const isCurrent = step === item.id;
                const isCompleted = step > item.id;
                return (
                  <li
                    key={item.id}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      isCurrent
                        ? 'border-brand-primary bg-brand-subtle text-brand-primary'
                        : isCompleted
                          ? 'border-status-stable-fg/30 bg-status-stable-bg text-status-stable-fg'
                          : 'border-border-default bg-bg-subtle text-text-secondary'
                    }`}
                  >
                    {isCompleted && (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                    )}
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ol>
          </nav>
        </Card>

        {isLoadingTanks && (
          <Card variant="subtle" className="py-10 text-center text-sm text-text-secondary">
            Carregando tanques disponíveis...
          </Card>
        )}

        {isTanksError && (
          <Card className="border-status-critical-fg/30 bg-status-critical-bg">
            <p className="text-sm font-medium text-status-critical-fg">
              Não foi possível carregar os tanques:{' '}
              {tanksError instanceof Error ? tanksError.message : 'erro inesperado.'}
            </p>
          </Card>
        )}

        {!isLoadingTanks && !isTanksError && selectedTank && (
          <Card className="space-y-6">
            {step === 1 && (
              <div className="space-y-5">
                <h2 className="text-base font-semibold text-text-primary">
                  1. Escolha o tanque e a quantidade de peixes
                </h2>

                <SelectField
                  label="Tanque de Cultivo"
                  value={selectedTank.id}
                  onChange={(e) => setSelectedTankId(e.target.value)}
                  options={(tanks ?? []).map((tank) => ({
                    value: tank.id,
                    label: `${tank.name} · ${tank.volumeM3} m³ (máx. ${tank.maxDensityKgM3} kg/m³)`,
                  }))}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Estocagem"
                      helpText="Quantidade total de peixes no tanque. Impacta diretamente o consumo de oxigênio dissolvido e a produção de amônia."
                    />
                    <InputField
                      label="Quantidade de Peixes"
                      type="number"
                      min={1}
                      suffix="peixes"
                      hint="Mínimo: 10 peixes"
                      value={Number.isFinite(batch.fishCount) ? batch.fishCount : ''}
                      onChange={(e) =>
                        updateBatchField('fishCount', Number(e.target.value))
                      }
                      error={errors.fishCount}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Biomassa unitária"
                      helpText="Peso médio individual no início da simulação (gramas). Multiplicado pela quantidade define a biomassa total."
                    />
                    <InputField
                      label="Peso Médio Inicial"
                      type="number"
                      min={1}
                      suffix="g"
                      hint="Fase engorda (585–1000 g)"
                      value={
                        Number.isFinite(batch.initialAvgWeightGrams)
                          ? batch.initialAvgWeightGrams
                          : ''
                      }
                      onChange={(e) =>
                        updateBatchField(
                          'initialAvgWeightGrams',
                          Number(e.target.value)
                        )
                      }
                      error={errors.initialAvgWeightGrams}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-default bg-bg-subtle px-4 py-3">
                  <div className="flex items-center gap-2 text-xs text-text-primary">
                    <span>
                      Densidade inicial calculada:{' '}
                      <strong className="font-mono font-semibold">
                        {projectedDensity.toFixed(1).replace('.', ',')} kg/m³
                      </strong>{' '}
                      <span className="text-text-secondary">
                        (limite do tanque: {selectedTank.maxDensityKgM3} kg/m³)
                      </span>
                    </span>
                    <HelpTooltip text="Cálculo preventivo: (peixes × peso médio) ÷ volume do tanque. Densidades acima da capacidade elevam o risco de hipóxia." />
                  </div>

                  <StatusBadge
                    status={densityStatus}
                    label={densityBadgeLabel}
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <h2 className="text-base font-semibold text-text-primary">
                  2. Defina o manejo e a duração
                </h2>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Faixa térmica"
                      helpText="Para tilápia-do-nilo, a faixa de conforto térmico situa-se entre 26 °C e 30 °C. Temperaturas elevadas reduzem a solubilidade do oxigênio."
                    />
                    <InputField
                      label="Temperatura da água"
                      type="number"
                      step="0.5"
                      suffix="°C"
                      value={
                        Number.isFinite(batch.waterTempCelsius)
                          ? batch.waterTempCelsius
                          : ''
                      }
                      onChange={(e) =>
                        updateBatchField(
                          'waterTempCelsius',
                          Number(e.target.value)
                        )
                      }
                      error={errors.waterTempCelsius}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Equilíbrio ácido-base"
                      helpText="O pH influencia diretamente a fração tóxica de amônia não-ionizada (NH₃) e a eficiência do biofiltro."
                    />
                    <InputField
                      label="pH inicial"
                      type="number"
                      step="0.1"
                      value={Number.isFinite(batch.ph) ? batch.ph : ''}
                      onChange={(e) =>
                        updateBatchField('ph', Number(e.target.value))
                      }
                      error={errors.ph}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Capacidade tampão"
                      helpText="Alcalinidade (mg/L CaCO₃) estabiliza o pH durante a nitrificação no biofiltro."
                    />
                    <InputField
                      label="Alcalinidade"
                      type="number"
                      min={0}
                      suffix="mg/L"
                      value={
                        Number.isFinite(batch.alkalinityMgLCaCO3)
                          ? batch.alkalinityMgLCaCO3
                          : ''
                      }
                      onChange={(e) =>
                        updateBatchField(
                          'alkalinityMgLCaCO3',
                          Number(e.target.value)
                        )
                      }
                      error={errors.alkalinityMgLCaCO3}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Oferta de ração"
                      helpText="Percentual da biomassa viva ofertado em ração por dia (% PV/dia). Excesso eleva amônia e demanda de oxigênio."
                    />
                    <InputField
                      label="Taxa de arraçoamento"
                      type="number"
                      step="0.1"
                      min={0}
                      suffix="%/dia"
                      value={
                        Number.isFinite(batch.dailyFeedRatePercent)
                          ? batch.dailyFeedRatePercent
                          : ''
                      }
                      onChange={(e) =>
                        updateBatchField(
                          'dailyFeedRatePercent',
                          Number(e.target.value)
                        )
                      }
                      error={errors.dailyFeedRatePercent}
                    />
                  </div>

                  <InputField
                    label="Tratos diários"
                    type="number"
                    min={1}
                    suffix="x/dia"
                    value={
                      Number.isFinite(batch.feedMealsPerDay)
                        ? batch.feedMealsPerDay
                        : ''
                    }
                    onChange={(e) =>
                      updateBatchField('feedMealsPerDay', Number(e.target.value))
                    }
                    error={errors.feedMealsPerDay}
                  />

                  <div className="space-y-1.5">
                    <FieldLabelWithHelp
                      label="Composição proteica"
                      helpText="Percentual de proteína bruta da ração. Maior teor proteico aumenta excreção de nitrogênio amoniacal."
                    />
                    <InputField
                      label="Proteína da ração"
                      type="number"
                      min={1}
                      max={100}
                      suffix="%"
                      value={
                        Number.isFinite(batch.proteinPercent)
                          ? batch.proteinPercent
                          : ''
                      }
                      onChange={(e) =>
                        updateBatchField('proteinPercent', Number(e.target.value))
                      }
                      error={errors.proteinPercent}
                    />
                  </div>
                </div>

                <div className="space-y-3 border-t border-border-default pt-4">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-text-primary">
                      Duração e velocidade
                    </span>
                    <HelpTooltip text="Tempo total simulado no tanque. Falhas programadas devem iniciar antes do término." />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <InputField
                      label="Tempo total da simulação"
                      type="number"
                      min={0.1}
                      step="any"
                      suffix="horas"
                      value={durationHours}
                      onChange={(e) => handleHoursInputChange(e.target.value)}
                      error={errors.durationSimulatedMinutes}
                    />

                    <div className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium text-text-primary">
                        Velocidade inicial
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        {SPEED_OPTIONS.map((spd) => (
                          <Button
                            key={spd}
                            variant={
                              speedMultiplier === spd ? 'primary' : 'secondary'
                            }
                            size="sm"
                            onClick={() => setSpeedMultiplier(spd)}
                          >
                            {spd}x
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {DURATION_PRESETS.map((opt) => (
                      <Button
                        key={opt.minutes}
                        variant={
                          durationMinutes === opt.minutes
                            ? 'primary'
                            : 'secondary'
                        }
                        size="sm"
                        onClick={() => {
                          setDurationMinutes(opt.minutes);
                          setErrors({});
                        }}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <h2 className="text-base font-semibold text-text-primary">
                  3. Falhas programadas e revisão
                </h2>

                <div className="rounded-lg border border-border-default bg-bg-subtle p-4 text-xs text-text-secondary space-y-1">
                  <p>
                    <strong className="text-text-primary">Tanque e Lote:</strong>{' '}
                    {selectedTank.name} ({selectedTank.volumeM3} m³) · {batch.fishCount}{' '}
                    peixes ({batch.initialAvgWeightGrams} g) · Densidade{' '}
                    <span className="font-mono font-semibold text-text-primary">
                      {projectedDensity.toFixed(1).replace('.', ',')} kg/m³
                    </span>
                  </p>
                  <p>
                    <strong className="text-text-primary">Água e Manejo:</strong>{' '}
                    {batch.waterTempCelsius} °C · pH {batch.ph} · Ração{' '}
                    {batch.dailyFeedRatePercent}%/dia · Duração{' '}
                    {(durationMinutes / 60).toFixed(1).replace('.0', '')} horas ({speedMultiplier}x)
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-text-primary">
                      Falhas programadas ({scheduledFaults.length})
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleAddFault}
                    >
                      <Plus className="h-4 w-4" aria-hidden={true} />
                      <span>Adicionar falha</span>
                    </Button>
                  </div>

                  {scheduledFaults.length === 0 ? (
                    <p className="rounded-lg border border-border-default bg-bg-subtle px-3 py-2 text-xs text-text-secondary">
                      Nenhuma falha programada. Você ainda poderá injetar eventos
                      durante a execução ao vivo.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {scheduledFaults.map((fault, index) => (
                        <div
                          key={index}
                          className="grid grid-cols-1 gap-3 rounded-lg border border-border-default bg-bg-subtle p-3 sm:grid-cols-12 sm:items-end"
                        >
                          <div className="sm:col-span-5">
                            <SelectField
                              label="Tipo de falha"
                              value={fault.type}
                              options={FAULT_OPTIONS}
                              onChange={(e) =>
                                handleUpdateFault(index, {
                                  type: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <InputField
                              label="Início (min)"
                              type="number"
                              min={0}
                              suffix="min"
                              value={
                                Number.isFinite(fault.startMinute)
                                  ? fault.startMinute
                                  : ''
                              }
                              onChange={(e) =>
                                handleUpdateFault(index, {
                                  startMinute: Number(e.target.value),
                                })
                              }
                              error={
                                errors[`scheduledFaults.${index}.startMinute`]
                              }
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <InputField
                              label="Duração (min)"
                              type="number"
                              min={1}
                              suffix="min"
                              value={fault.durationMinutes ?? ''}
                              onChange={(e) =>
                                handleUpdateFault(index, {
                                  durationMinutes: Number(e.target.value),
                                })
                              }
                              error={
                                errors[`scheduledFaults.${index}.durationMinutes`]
                              }
                            />
                          </div>
                          <div className="flex justify-end sm:col-span-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Remover falha ${index + 1}`}
                              onClick={() => handleRemoveFault(index)}
                            >
                              <Trash2 className="h-4 w-4 text-status-critical-fg" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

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
              </div>
            )}

            <div
              className={`flex items-center pt-2 ${
                step > 1 ? 'justify-between' : 'justify-end'
              }`}
            >
              {step > 1 && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (step === 2) setStep(1);
                    else if (step === 3) setStep(2);
                  }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden={true} />
                  <span>Anterior</span>
                </Button>
              )}

              {step === 1 && (
                <Button onClick={handleNextStep}>
                  <span>Próxima etapa: Manejo e Duração</span>
                  <ArrowRight className="h-4 w-4" aria-hidden={true} />
                </Button>
              )}

              {step === 2 && (
                <Button onClick={handleNextStep}>
                  <span>Próxima etapa: Falhas e Revisão</span>
                  <ArrowRight className="h-4 w-4" aria-hidden={true} />
                </Button>
              )}

              {step === 3 && (
                <Button
                  onClick={handleSubmit}
                  disabled={createRunMutation.isPending}
                >
                  <span>
                    {createRunMutation.isPending
                      ? 'Iniciando simulação...'
                      : 'Iniciar Simulação'}
                  </span>
                </Button>
              )}
            </div>
          </Card>
        )}
      </div>
    </PageShell>
  );
}
