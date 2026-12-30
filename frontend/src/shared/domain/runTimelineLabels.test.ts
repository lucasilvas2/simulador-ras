import { describe, expect, it } from 'vitest';
import type { RunEvent } from '../api/types';
import {
  INTERNAL_LIFECYCLE_KINDS,
  describeFaultTitle,
  formatAlertTitle,
  formatKg,
  formatMetricUnit,
  formatSimClock,
  resolveEventKind,
  shortKindLabel,
} from './runTimelineLabels';

function makeEvent(overrides: Partial<RunEvent> = {}): RunEvent {
  return {
    id: 'ev-1',
    eventId: 'ev-1',
    runId: 'run-1',
    simulatedMinute: 60,
    kind: 'TEMP_CHANGE',
    action: 'INJECT',
    targetEventId: null,
    status: 'APPLIED',
    reason: null,
    details: {},
    occurredAt: '2026-12-29T12:00:00Z',
    ...overrides,
  };
}

describe('INTERNAL_LIFECYCLE_KINDS', () => {
  it('contains all internal lifecycle and control event kinds', () => {
    expect(Array.from(INTERNAL_LIFECYCLE_KINDS)).toEqual([
      'RUN_STARTED',
      'RUN_PAUSED',
      'RUN_RESUMED',
      'RUN_COMPLETED',
      'RUN_STOPPED',
      'RUN_FAILED',
      'CONTROL',
    ]);
  });
});

describe('formatSimClock', () => {
  it('formats minutes into HHhMM with zero padding', () => {
    expect(formatSimClock(0)).toBe('00h00');
    expect(formatSimClock(75)).toBe('01h15');
    expect(formatSimClock(420)).toBe('07h00');
    expect(formatSimClock(1440)).toBe('24h00');
  });
});

describe('formatKg', () => {
  it('formats finite numbers with 2 decimal places and comma separator', () => {
    expect(formatKg(2.5)).toBe('2,50');
    expect(formatKg(0)).toBe('0,00');
  });

  it('falls back to 0,00 for non-numeric or non-finite values', () => {
    expect(formatKg(undefined)).toBe('0,00');
    expect(formatKg(null)).toBe('0,00');
    expect(formatKg('1.5')).toBe('0,00');
    expect(formatKg(Number.NaN)).toBe('0,00');
  });
});

describe('resolveEventKind', () => {
  it('resolves FAULT_STARTED and FAULT_ENDED using action and ended flag', () => {
    expect(
      resolveEventKind(
        makeEvent({ kind: 'FAULT_STARTED', action: 'FILTER_DEGRADATION' })
      )
    ).toEqual({ kind: 'FILTER_DEGRADATION', ended: false });

    expect(
      resolveEventKind(
        makeEvent({ kind: 'FAULT_ENDED', action: 'FILTER_DEGRADATION' })
      )
    ).toEqual({ kind: 'FILTER_DEGRADATION', ended: true });
  });

  it('resolves RESTORE_AERATION action and falls back to kind otherwise', () => {
    expect(
      resolveEventKind(
        makeEvent({ kind: 'INTERVENTION', action: 'RESTORE_AERATION' })
      )
    ).toEqual({ kind: 'RESTORE_AERATION', ended: false });

    expect(
      resolveEventKind(makeEvent({ kind: 'OVERFEEDING', action: 'INJECT' }))
    ).toEqual({ kind: 'OVERFEEDING', ended: false });
  });
});

describe('describeFaultTitle', () => {
  it('formats known fault kinds with optional details in Portuguese', () => {
    expect(describeFaultTitle('AERATION_OFF', { durationMinutes: 45 })).toBe(
      'Queda de Energia (45 min)'
    );
    expect(describeFaultTitle('AERATION_OFF')).toBe('Queda de Energia');
    expect(describeFaultTitle('RESTORE_AERATION')).toBe('Aeração religada');
    expect(describeFaultTitle('TEMP_CHANGE', { targetTempCelsius: 31.5 })).toBe(
      'Alteração Térmica → 31,5 °C'
    );
    expect(describeFaultTitle('OVERFEEDING', { extraFeedKg: 2.5 })).toBe(
      'Superalimentação (+2,5 kg)'
    );
    expect(describeFaultTitle('FILTER_DEGRADATION')).toBe(
      'Degradação do Biofiltro'
    );
    expect(describeFaultTitle('INTERVENE')).toBe('Intervenção operacional');
  });

  it('returns raw kind as fallback for unknown fault kinds', () => {
    expect(describeFaultTitle('UNKNOWN_FAULT')).toBe('UNKNOWN_FAULT');
  });
});

describe('shortKindLabel', () => {
  it('returns concise Portuguese labels for known event kinds', () => {
    expect(shortKindLabel('AERATION_OFF')).toBe('Aeração desligada');
    expect(shortKindLabel('RESTORE_AERATION')).toBe('Aeração religada');
    expect(shortKindLabel('TEMP_CHANGE')).toBe('Alteração térmica');
    expect(shortKindLabel('OVERFEEDING')).toBe('Superalimentação');
    expect(shortKindLabel('FILTER_DEGRADATION')).toBe(
      'Degradação do Biofiltro'
    );
    expect(shortKindLabel('INTERVENE')).toBe('Intervenção operacional');
    expect(shortKindLabel('OTHER')).toBe('Evento operacional');
  });
});

describe('formatAlertTitle', () => {
  it('maps canonical RAS alert types to readable Portuguese titles', () => {
    expect(formatAlertTitle('HIGH_NITRITE')).toBe('Nitrito elevado (NO₂⁻)');
    expect(formatAlertTitle('LOW_OXYGEN')).toBe(
      'Oxigênio Dissolvido baixo (OD)'
    );
    expect(formatAlertTitle('HIGH_AMMONIA')).toBe(
      'Amônia Tóxica elevada (NH₃)'
    );
    expect(formatAlertTitle('HIGH_CO2')).toBe(
      'Dióxido de Carbono elevado (CO₂)'
    );
    expect(formatAlertTitle('HIGH_TEMP')).toBe('Temperatura fora da faixa');
    expect(formatAlertTitle('LOW_TEMP')).toBe('Temperatura fora da faixa');
  });

  it('falls back to metric mapping when alertType is generic or unknown', () => {
    expect(formatAlertTitle('THRESHOLD_BREACH', 'no2MgL')).toBe(
      'Nitrito elevado (NO₂⁻)'
    );
    expect(formatAlertTitle('THRESHOLD_BREACH', 'odMgL')).toBe(
      'Oxigênio Dissolvido baixo (OD)'
    );
    expect(formatAlertTitle('THRESHOLD_BREACH', 'nh3MgL')).toBe(
      'Amônia Tóxica elevada (NH₃)'
    );
    expect(formatAlertTitle('THRESHOLD_BREACH', 'co2MgL')).toBe(
      'Dióxido de Carbono elevado (CO₂)'
    );
    expect(formatAlertTitle('THRESHOLD_BREACH', 'tempC')).toBe(
      'Temperatura fora da faixa'
    );
  });

  it('returns a readable fallback when neither alertType nor metric is mapped', () => {
    expect(formatAlertTitle('CUSTOM_WATER_ALERT')).toBe('Custom water alert');
    expect(formatAlertTitle('', 'customMetric')).toBe('Alerta (customMetric)');
    expect(formatAlertTitle('')).toBe('Alerta operacional');
  });
});

describe('formatMetricUnit', () => {
  it('returns expected units for RAS telemetry metrics', () => {
    expect(formatMetricUnit('no2MgL')).toBe('mg/L');
    expect(formatMetricUnit('odMgL')).toBe('mg/L');
    expect(formatMetricUnit('nh3MgL')).toBe('mg/L');
    expect(formatMetricUnit('co2MgL')).toBe('mg/L');
    expect(formatMetricUnit('tanMgL')).toBe('mg/L');
    expect(formatMetricUnit('tempC')).toBe('°C');
    expect(formatMetricUnit('odSatPct')).toBe('%');
    expect(formatMetricUnit('survivalPct')).toBe('%');
    expect(formatMetricUnit('biomassKg')).toBe('kg');
    expect(formatMetricUnit('ph')).toBe('');
    expect(formatMetricUnit('unknownMetric')).toBe('');
  });
});
