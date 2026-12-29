import { describe, expect, it } from 'vitest';
import type { BatchConfig } from '../../shared/api/types';
import {
  calculateProjectedDensityKgM3,
  getDensityStatusMeta,
  validateRunInput,
} from './validation';

const VALID_BATCH: BatchConfig = {
  fishCount: 1000,
  initialAvgWeightGrams: 150,
  waterTempCelsius: 28,
  ph: 7.2,
  alkalinityMgLCaCO3: 100,
  dailyFeedRatePercent: 3.0,
  feedMealsPerDay: 4,
  proteinPercent: 32,
};

describe('calculateProjectedDensityKgM3', () => {
  it('computes density in kg/m3 from fishCount, avgWeightGrams and tank volume', () => {
    // 1000 fish * 150 g = 150 kg; 150 kg / 10 m3 = 15 kg/m3
    expect(calculateProjectedDensityKgM3(1000, 150, 10)).toBeCloseTo(15, 2);
  });

  it('returns 0 when volume or fish parameters are non-positive', () => {
    expect(calculateProjectedDensityKgM3(0, 150, 10)).toBe(0);
    expect(calculateProjectedDensityKgM3(1000, 0, 10)).toBe(0);
    expect(calculateProjectedDensityKgM3(1000, 150, 0)).toBe(0);
    expect(calculateProjectedDensityKgM3(-5, 150, 10)).toBe(0);
  });
});

describe('validateRunInput', () => {
  it('accepts valid duration, batch and scheduled faults within duration', () => {
    const result = validateRunInput({
      durationSimulatedMinutes: 120,
      batch: VALID_BATCH,
      scheduledFaults: [
        { type: 'AERATION_OFF', startMinute: 30, durationMinutes: 20 },
      ],
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual({});
  });

  it('rejects duration <= 0', () => {
    const zeroResult = validateRunInput({
      durationSimulatedMinutes: 0,
      batch: VALID_BATCH,
    });
    expect(zeroResult.valid).toBe(false);
    expect(zeroResult.errors.durationSimulatedMinutes).toBeDefined();

    const negativeResult = validateRunInput({
      durationSimulatedMinutes: -30,
      batch: VALID_BATCH,
    });
    expect(negativeResult.valid).toBe(false);
    expect(negativeResult.errors.durationSimulatedMinutes).toBeDefined();
  });

  it('blocks scheduled faults with startMinute >= durationSimulatedMinutes', () => {
    const atBoundary = validateRunInput({
      durationSimulatedMinutes: 60,
      batch: VALID_BATCH,
      scheduledFaults: [
        { type: 'AERATION_OFF', startMinute: 60, durationMinutes: 10 },
      ],
    });

    expect(atBoundary.valid).toBe(false);
    expect(atBoundary.errors['scheduledFaults.0.startMinute']).toBeDefined();

    const afterEnd = validateRunInput({
      durationSimulatedMinutes: 60,
      batch: VALID_BATCH,
      scheduledFaults: [
        { type: 'AERATION_OFF', startMinute: 90, durationMinutes: 10 },
      ],
    });

    expect(afterEnd.valid).toBe(false);
    expect(afterEnd.errors['scheduledFaults.0.startMinute']).toBeDefined();
  });

  it('rejects negative or biologically invalid batch values', () => {
    const result = validateRunInput({
      durationSimulatedMinutes: 60,
      batch: {
        ...VALID_BATCH,
        fishCount: -10,
        initialAvgWeightGrams: 0,
        waterTempCelsius: 48,
        ph: 12,
        alkalinityMgLCaCO3: -5,
        dailyFeedRatePercent: -1,
        feedMealsPerDay: 0,
        proteinPercent: 120,
      },
    });

    expect(result.valid).toBe(false);
    expect(result.errors.fishCount).toBeDefined();
    expect(result.errors.initialAvgWeightGrams).toBeDefined();
    expect(result.errors.waterTempCelsius).toBeDefined();
    expect(result.errors.ph).toBeDefined();
    expect(result.errors.alkalinityMgLCaCO3).toBeDefined();
    expect(result.errors.dailyFeedRatePercent).toBeDefined();
    expect(result.errors.feedMealsPerDay).toBeDefined();
    expect(result.errors.proteinPercent).toBeDefined();
  });

  it('requires finite params.targetTempCelsius for TEMP_CHANGE', () => {
    const missingTemp = validateRunInput({
      durationSimulatedMinutes: 120,
      batch: VALID_BATCH,
      scheduledFaults: [
        { type: 'TEMP_CHANGE', startMinute: 20, durationMinutes: 30 },
      ],
    });
    expect(missingTemp.valid).toBe(false);
    expect(
      missingTemp.errors['scheduledFaults.0.targetTempCelsius']
    ).toBeDefined();

    const validTemp = validateRunInput({
      durationSimulatedMinutes: 120,
      batch: VALID_BATCH,
      scheduledFaults: [
        {
          type: 'TEMP_CHANGE',
          startMinute: 20,
          durationMinutes: 30,
          params: { targetTempCelsius: 32 },
        },
      ],
    });
    expect(validTemp.valid).toBe(true);
  });

  it('requires params.extraFeedKg > 0 for OVERFEEDING and allows omitted durationMinutes', () => {
    const missingFeed = validateRunInput({
      durationSimulatedMinutes: 120,
      batch: VALID_BATCH,
      scheduledFaults: [{ type: 'OVERFEEDING', startMinute: 30 }],
    });
    expect(missingFeed.valid).toBe(false);
    expect(missingFeed.errors['scheduledFaults.0.extraFeedKg']).toBeDefined();

    const zeroFeed = validateRunInput({
      durationSimulatedMinutes: 120,
      batch: VALID_BATCH,
      scheduledFaults: [
        {
          type: 'OVERFEEDING',
          startMinute: 30,
          params: { extraFeedKg: 0 },
        },
      ],
    });
    expect(zeroFeed.valid).toBe(false);
    expect(zeroFeed.errors['scheduledFaults.0.extraFeedKg']).toBeDefined();

    const validOverfeeding = validateRunInput({
      durationSimulatedMinutes: 120,
      batch: VALID_BATCH,
      scheduledFaults: [
        {
          type: 'OVERFEEDING',
          startMinute: 30,
          params: { extraFeedKg: 2.5 },
        },
      ],
    });
    expect(validOverfeeding.valid).toBe(true);
  });
});

describe('getDensityStatusMeta', () => {
  it('returns Estável when density is below 85% of max capacity', () => {
    expect(getDensityStatusMeta(84.9, 100)).toEqual({
      status: 'STABLE',
      label: 'Estável',
    });
  });

  it('returns Próxima do limite when density is between 85% and < 99.95%', () => {
    expect(getDensityStatusMeta(85, 100)).toEqual({
      status: 'WARNING',
      label: 'Próxima do limite',
    });
    expect(getDensityStatusMeta(99.9, 100)).toEqual({
      status: 'WARNING',
      label: 'Próxima do limite',
    });
  });

  it('returns No limite (WARNING) when density is at 100% (>= 99.95% and <= 100%)', () => {
    expect(getDensityStatusMeta(99.95, 100)).toEqual({
      status: 'WARNING',
      label: 'No limite',
    });
    expect(getDensityStatusMeta(100, 100)).toEqual({
      status: 'WARNING',
      label: 'No limite',
    });
  });

  it('returns Acima da capacidade (CRITICAL) when density exceeds 100%', () => {
    expect(getDensityStatusMeta(100.1, 100)).toEqual({
      status: 'CRITICAL',
      label: 'Acima da capacidade',
    });
  });
});
