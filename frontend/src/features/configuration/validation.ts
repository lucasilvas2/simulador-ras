import type { BatchConfig, ScheduledFault } from '../../shared/api/types';
import type { RasStatus } from '../../shared/domain/rasThresholds';

export interface RunValidationInput {
  durationSimulatedMinutes: number;
  batch?: BatchConfig;
  scheduledFaults?: ScheduledFault[];
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

/**
 * Calculates projected biomass density in kg/m³ from fish count, average weight (g),
 * and tank volume (m³). Returns 0 when any input is non-positive or non-finite.
 */
export function calculateProjectedDensityKgM3(
  fishCount: number,
  avgWeightGrams: number,
  volumeM3: number
): number {
  if (
    !Number.isFinite(fishCount) ||
    !Number.isFinite(avgWeightGrams) ||
    !Number.isFinite(volumeM3) ||
    fishCount <= 0 ||
    avgWeightGrams <= 0 ||
    volumeM3 <= 0
  ) {
    return 0;
  }

  return (fishCount * avgWeightGrams) / 1000 / volumeM3;
}

export interface DensityStatusMeta {
  status: RasStatus;
  label: string;
}

/**
 * Returns both status and user-facing label for projected stocking density
 * relative to the tank's maximum capacity.
 */
export function getDensityStatusMeta(
  densityKgM3: number,
  maxDensityKgM3: number
): DensityStatusMeta {
  if (maxDensityKgM3 <= 0) {
    return { status: 'WARNING', label: 'Próxima do limite' };
  }
  const ratio = densityKgM3 / maxDensityKgM3;
  if (ratio > 1) {
    return { status: 'CRITICAL', label: 'Acima da capacidade' };
  }
  if (ratio >= 0.9995) {
    return { status: 'WARNING', label: 'No limite' };
  }
  if (ratio >= 0.85) {
    return { status: 'WARNING', label: 'Próxima do limite' };
  }
  return { status: 'STABLE', label: 'Estável' };
}

/**
 * Classifies projected stocking density relative to the tank's maximum capacity.
 */
export function classifyProjectedDensity(
  densityKgM3: number,
  maxDensityKgM3: number
): RasStatus {
  return getDensityStatusMeta(densityKgM3, maxDensityKgM3).status;
}

/**
 * Validates simulation run parameters before submission to prevent invalid
 * durations, out-of-range biological parameters, or faults scheduled after end.
 */
export function validateRunInput(input: RunValidationInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (
    !Number.isFinite(input.durationSimulatedMinutes) ||
    input.durationSimulatedMinutes <= 0
  ) {
    errors.durationSimulatedMinutes =
      'A duração simulada deve ser maior que zero.';
  }

  if (input.batch) {
    const b = input.batch;
    if (!Number.isFinite(b.fishCount) || b.fishCount <= 0) {
      errors.fishCount = 'A quantidade de peixes deve ser maior que zero.';
    }
    if (!Number.isFinite(b.initialAvgWeightGrams) || b.initialAvgWeightGrams <= 0) {
      errors.initialAvgWeightGrams =
        'O peso médio inicial deve ser maior que zero.';
    }
    if (
      !Number.isFinite(b.waterTempCelsius) ||
      b.waterTempCelsius < 10 ||
      b.waterTempCelsius > 40
    ) {
      errors.waterTempCelsius =
        'A temperatura da água deve estar entre 10 °C e 40 °C.';
    }
    if (!Number.isFinite(b.ph) || b.ph < 4 || b.ph > 10) {
      errors.ph = 'O pH deve estar entre 4,0 e 10,0.';
    }
    if (!Number.isFinite(b.alkalinityMgLCaCO3) || b.alkalinityMgLCaCO3 < 0) {
      errors.alkalinityMgLCaCO3 = 'A alcalinidade não pode ser negativa.';
    }
    if (
      !Number.isFinite(b.dailyFeedRatePercent) ||
      b.dailyFeedRatePercent < 0 ||
      b.dailyFeedRatePercent > 20
    ) {
      errors.dailyFeedRatePercent =
        'A taxa de arraçoamento deve estar entre 0% e 20%.';
    }
    if (!Number.isFinite(b.feedMealsPerDay) || b.feedMealsPerDay <= 0) {
      errors.feedMealsPerDay =
        'O número de tratos diários deve ser maior que zero.';
    }
    if (
      !Number.isFinite(b.proteinPercent) ||
      b.proteinPercent <= 0 ||
      b.proteinPercent > 100
    ) {
      errors.proteinPercent =
        'O percentual de proteína deve estar entre 1% e 100%.';
    }
  }

  if (input.scheduledFaults) {
    input.scheduledFaults.forEach((fault, index) => {
      if (!Number.isFinite(fault.startMinute) || fault.startMinute < 0) {
        errors[`scheduledFaults.${index}.startMinute`] =
          'O minuto de início não pode ser negativo.';
      } else if (
        Number.isFinite(input.durationSimulatedMinutes) &&
        input.durationSimulatedMinutes > 0 &&
        fault.startMinute >= input.durationSimulatedMinutes
      ) {
        errors[`scheduledFaults.${index}.startMinute`] =
          'A falha programada deve iniciar antes do término da simulação.';
      }

      if (
        fault.durationMinutes !== undefined &&
        fault.durationMinutes !== null &&
        (!Number.isFinite(fault.durationMinutes) || fault.durationMinutes <= 0)
      ) {
        errors[`scheduledFaults.${index}.durationMinutes`] =
          'A duração da falha deve ser maior que zero.';
      }

      if (fault.type === 'TEMP_CHANGE') {
        const rawTargetTemp = fault.params?.targetTempCelsius;
        const targetTemp =
          typeof rawTargetTemp === 'number'
            ? rawTargetTemp
            : Number(rawTargetTemp);
        if (
          rawTargetTemp === undefined ||
          rawTargetTemp === null ||
          rawTargetTemp === '' ||
          !Number.isFinite(targetTemp)
        ) {
          errors[`scheduledFaults.${index}.targetTempCelsius`] =
            'Informe a temperatura alvo em °C.';
        }
      }

      if (fault.type === 'OVERFEEDING') {
        const rawExtraFeed = fault.params?.extraFeedKg;
        const extraFeed =
          typeof rawExtraFeed === 'number'
            ? rawExtraFeed
            : Number(rawExtraFeed);
        if (
          rawExtraFeed === undefined ||
          rawExtraFeed === null ||
          rawExtraFeed === '' ||
          !Number.isFinite(extraFeed) ||
          extraFeed <= 0
        ) {
          errors[`scheduledFaults.${index}.extraFeedKg`] =
            'Informe a quantidade de ração extra (kg) maior que zero.';
        }
      }
    });
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
