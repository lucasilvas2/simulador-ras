import { describe, expect, it } from 'vitest';
import type { SummaryMetrics } from '../api/types';
import {
  classifyRunStatus,
  formatPresetLabel,
  formatRunDateTime,
  formatRunDisplayName,
  formatRunDuration,
  formatRunSelectLabel,
} from './runLabels';

function makeMetrics(overrides: Partial<SummaryMetrics> = {}): SummaryMetrics {
  return {
    minOdMgL: 5.8,
    maxNh3MgL: 0.012,
    maxCo2MgL: 8.5,
    maxNo2MgL: 0.1,
    finalBiomassKg: 145.0,
    finalSurvivalPct: 99.0,
    finalFcr: 1.25,
    totalAlertsCount: 0,
    criticalAlertsCount: 0,
    ...overrides,
  };
}

describe('runLabels', () => {
  describe('formatPresetLabel', () => {
    it('maps known backend and legacy preset IDs to Portuguese labels', () => {
      expect(formatPresetLabel('STABLE')).toBe('Cenário Base');
      expect(formatPresetLabel('preset-base')).toBe('Cenário Base');
      expect(formatPresetLabel('POWER_OUTAGE')).toBe('Queda de Energia');
      expect(formatPresetLabel('preset-blackout')).toBe('Queda de Energia');
      expect(formatPresetLabel('OVERSTOCKING_CARRYING_CAPACITY')).toBe('Superdensidade');
      expect(formatPresetLabel('preset-overstocking')).toBe('Superdensidade');
      expect(formatPresetLabel('OVERFEEDING')).toBe('Superalimentação');
      expect(formatPresetLabel('preset-overfeeding')).toBe('Superalimentação');
    });

    it('falls back to Cenário Personalizado for null or unknown preset IDs', () => {
      expect(formatPresetLabel(null)).toBe('Cenário Personalizado');
      expect(formatPresetLabel('UNKNOWN_PRESET')).toBe('Cenário Personalizado');
      expect(formatPresetLabel('')).toBe('Cenário Personalizado');
    });
  });

  describe('formatRunDateTime', () => {
    it('formats valid ISO dates as DD/MM HH:mm in UTC', () => {
      expect(formatRunDateTime('2026-12-29T10:05:00Z')).toBe('29/12 10:05');
      expect(formatRunDateTime('2026-01-03T04:07:00Z')).toBe('03/01 04:07');
    });

    it('returns em dash for invalid dates', () => {
      expect(formatRunDateTime('')).toBe('—');
      expect(formatRunDateTime('   ')).toBe('—');
      expect(formatRunDateTime('not-a-date')).toBe('—');
    });
  });

  describe('formatRunDuration', () => {
    it('returns em dash when duration is null', () => {
      expect(formatRunDuration(null)).toBe('—');
    });

    it('formats exact hour multiples >= 60 as Xh', () => {
      expect(formatRunDuration(60)).toBe('1h');
      expect(formatRunDuration(120)).toBe('2h');
      expect(formatRunDuration(720)).toBe('12h');
    });

    it('formats sub-hour or non-exact-hour durations in minutes', () => {
      expect(formatRunDuration(0)).toBe('0 min');
      expect(formatRunDuration(45)).toBe('45 min');
      expect(formatRunDuration(90)).toBe('90 min');
    });
  });

  describe('formatRunDisplayName', () => {
    it('returns trimmed custom name when provided', () => {
      expect(
        formatRunDisplayName({
          name: '  Teste Aeração 50%  ',
          presetId: 'POWER_OUTAGE',
          createdAt: '2026-12-29T11:20:00Z',
        })
      ).toBe('Teste Aeração 50%');
    });

    it('falls back to "<Cenário> · <DD/MM HH:mm>" when name is empty, null, or undefined', () => {
      expect(
        formatRunDisplayName({
          name: null,
          presetId: 'STABLE',
          createdAt: '2026-12-29T10:05:00Z',
        })
      ).toBe('Cenário Base · 29/12 10:05');

      expect(
        formatRunDisplayName({
          name: '   ',
          presetId: 'POWER_OUTAGE',
          createdAt: '2026-12-29T11:20:00Z',
        })
      ).toBe('Queda de Energia · 29/12 11:20');

      expect(
        formatRunDisplayName({
          presetId: null,
          createdAt: '2026-12-29T10:05:00Z',
        })
      ).toBe('Cenário Personalizado · 29/12 10:05');
    });

    it('never exposes run UUID even when id is present on the object', () => {
      const runWithId = {
        id: 'b9b1e1f5-c404-482f-a24a-4982fb4278cf',
        name: null,
        presetId: 'OVERSTOCKING_CARRYING_CAPACITY',
        createdAt: '2026-12-29T10:05:00Z',
      };
      const label = formatRunDisplayName(runWithId);
      expect(label).not.toContain('b9b1e1f5');
      expect(label).not.toContain('OVERSTOCKING_CARRYING_CAPACITY');
      expect(label).toBe('Superdensidade · 29/12 10:05');
    });
  });

  describe('formatRunSelectLabel', () => {
    it('formats custom-named run with scenario, date/time, and duration', () => {
      expect(
        formatRunSelectLabel({
          name: 'Teste Aeração 50%',
          presetId: 'POWER_OUTAGE',
          createdAt: '2026-12-29T11:20:00Z',
          totalSimulatedMinutes: 720,
        })
      ).toBe('Teste Aeração 50% · Queda de Energia · 29/12 11:20 · 12h');
    });

    it('formats unnamed run without duplicating scenario and includes duration', () => {
      expect(
        formatRunSelectLabel({
          name: null,
          presetId: 'STABLE',
          createdAt: '2026-12-29T10:05:00Z',
          totalSimulatedMinutes: 120,
        })
      ).toBe('Cenário Base · 29/12 10:05 · 2h');
    });

    it('omits duration when totalSimulatedMinutes is null', () => {
      expect(
        formatRunSelectLabel({
          name: 'Teste sem duração',
          presetId: 'OVERFEEDING',
          createdAt: '2026-12-29T14:30:00Z',
          totalSimulatedMinutes: null,
        })
      ).toBe('Teste sem duração · Superalimentação · 29/12 14:30');

      expect(
        formatRunSelectLabel({
          name: '   ',
          presetId: null,
          createdAt: '2026-12-29T14:30:00Z',
          totalSimulatedMinutes: null,
        })
      ).toBe('Cenário Personalizado · 29/12 14:30');
    });

    it('never exposes run UUID in select label', () => {
      const runWithId = {
        id: 'b9b1e1f5-c404-482f-a24a-4982fb4278cf',
        name: null,
        presetId: 'POWER_OUTAGE',
        createdAt: '2026-12-29T11:20:00Z',
        totalSimulatedMinutes: 90,
      };
      const label = formatRunSelectLabel(runWithId);
      expect(label).not.toContain('b9b1e1f5');
      expect(label).not.toContain('POWER_OUTAGE');
      expect(label).toBe('Queda de Energia · 29/12 11:20 · 90 min');
    });
  });

  describe('classifyRunStatus', () => {
    it('returns WARNING when metrics are null', () => {
      expect(classifyRunStatus(null)).toBe('WARNING');
    });

    it('returns STABLE when all thresholds are within nominal limits', () => {
      expect(classifyRunStatus(makeMetrics())).toBe('STABLE');
    });

    it('returns WARNING on moderate OD, FCR, alert count, or survival deviations', () => {
      expect(classifyRunStatus(makeMetrics({ minOdMgL: 4.2 }))).toBe('WARNING');
      expect(classifyRunStatus(makeMetrics({ finalFcr: 1.4 }))).toBe('WARNING');
      expect(classifyRunStatus(makeMetrics({ totalAlertsCount: 1 }))).toBe('WARNING');
      expect(classifyRunStatus(makeMetrics({ finalSurvivalPct: 97.5 }))).toBe('WARNING');
    });

    it('returns CRITICAL when OD, FCR, critical alerts, or survival breach critical limits', () => {
      expect(classifyRunStatus(makeMetrics({ minOdMgL: 2.9 }))).toBe('CRITICAL');
      expect(classifyRunStatus(makeMetrics({ finalFcr: 1.55 }))).toBe('CRITICAL');
      expect(classifyRunStatus(makeMetrics({ criticalAlertsCount: 1, totalAlertsCount: 1 }))).toBe(
        'CRITICAL'
      );
      expect(classifyRunStatus(makeMetrics({ finalSurvivalPct: 94.9 }))).toBe('CRITICAL');
    });
  });
});
