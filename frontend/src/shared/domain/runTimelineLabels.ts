import type { RunEvent } from '../api/types';

export const INTERNAL_LIFECYCLE_KINDS = new Set([
  'RUN_STARTED',
  'RUN_PAUSED',
  'RUN_RESUMED',
  'RUN_COMPLETED',
  'RUN_STOPPED',
  'RUN_FAILED',
  'CONTROL',
]);

const SHORT_KIND_LABELS: Record<string, string> = {
  AERATION_OFF: 'Aeração desligada',
  RESTORE_AERATION: 'Aeração religada',
  TEMP_CHANGE: 'Alteração térmica',
  OVERFEEDING: 'Superalimentação',
  FILTER_DEGRADATION: 'Degradação do Biofiltro',
  INTERVENE: 'Intervenção operacional',
};

const ALERT_TYPE_LABELS: Record<string, string> = {
  HIGH_NITRITE: 'Nitrito elevado (NO₂⁻)',
  LOW_OXYGEN: 'Oxigênio Dissolvido baixo (OD)',
  LOW_OD: 'Oxigênio Dissolvido baixo (OD)',
  HYPOXIA: 'Oxigênio Dissolvido baixo (OD)',
  HIGH_AMMONIA: 'Amônia Tóxica elevada (NH₃)',
  HIGH_NH3: 'Amônia Tóxica elevada (NH₃)',
  HIGH_CO2: 'Dióxido de Carbono elevado (CO₂)',
  HIGH_TEMP: 'Temperatura fora da faixa',
  LOW_TEMP: 'Temperatura fora da faixa',
  HIGH_PH: 'pH fora da faixa',
  LOW_PH: 'pH fora da faixa',
  LOW_ALKALINITY: 'Alcalinidade baixa',
  HIGH_TAN: 'Nitrogênio Amoniacal Total elevado (TAN)',
  LOW_SURVIVAL: 'Sobrevivência em queda',
  HIGH_FCR: 'Conversão alimentar elevada (FCR)',
};

const METRIC_ALERT_LABELS: Record<string, string> = {
  no2MgL: 'Nitrito elevado (NO₂⁻)',
  odMgL: 'Oxigênio Dissolvido baixo (OD)',
  nh3MgL: 'Amônia Tóxica elevada (NH₃)',
  co2MgL: 'Dióxido de Carbono elevado (CO₂)',
  tempC: 'Temperatura fora da faixa',
  ph: 'pH fora da faixa',
  alkalinityMgLCaCO3: 'Alcalinidade baixa',
  tanMgL: 'Nitrogênio Amoniacal Total elevado (TAN)',
  survivalPct: 'Sobrevivência em queda',
  fcr: 'Conversão alimentar elevada (FCR)',
};

const METRIC_UNITS: Record<string, string> = {
  odMgL: 'mg/L',
  no2MgL: 'mg/L',
  nh3MgL: 'mg/L',
  co2MgL: 'mg/L',
  tanMgL: 'mg/L',
  alkalinityMgLCaCO3: 'mg/L CaCO₃',
  tempC: '°C',
  odSatPct: '%',
  survivalPct: '%',
  avgWeightGrams: 'g',
  biomassKg: 'kg',
  cumulativeFeedKg: 'kg',
  livingFishCount: 'peixes',
};

/**
 * Formats simulated elapsed minutes as "HHhMM".
 */
export function formatSimClock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}h${mins.toString().padStart(2, '0')}`;
}

/**
 * Formats a feed/biomass quantity in kilograms with 2 decimal places and comma separator.
 */
export function formatKg(value: unknown): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return num.toFixed(2).replace('.', ',');
}

/**
 * Normalizes FAULT_STARTED / FAULT_ENDED / RESTORE_AERATION events into their effective kind and ended flag.
 */
export function resolveEventKind(ev: RunEvent): { kind: string; ended: boolean } {
  if (ev.kind === 'FAULT_STARTED') {
    return { kind: ev.action || ev.kind, ended: false };
  }
  if (ev.kind === 'FAULT_ENDED') {
    return { kind: ev.action || ev.kind, ended: true };
  }
  if (ev.action === 'RESTORE_AERATION') {
    return { kind: 'RESTORE_AERATION', ended: false };
  }
  return { kind: ev.kind, ended: false };
}

/**
 * Formats a fault or intervention kind with optional payload details into a human-readable Portuguese title.
 */
export function describeFaultTitle(
  kind: string,
  details?: Record<string, unknown>
): string {
  if (kind === 'AERATION_OFF') {
    const dur =
      typeof details?.durationMinutes === 'number'
        ? ` (${details.durationMinutes} min)`
        : '';
    return `Queda de Energia${dur}`;
  }
  if (kind === 'RESTORE_AERATION') {
    return 'Aeração religada';
  }
  if (kind === 'TEMP_CHANGE') {
    const temp =
      typeof details?.targetTempCelsius === 'number'
        ? ` → ${details.targetTempCelsius.toFixed(1).replace('.', ',')} °C`
        : '';
    return `Alteração Térmica${temp}`;
  }
  if (kind === 'OVERFEEDING') {
    const kg =
      typeof details?.extraFeedKg === 'number'
        ? ` (+${details.extraFeedKg.toFixed(1).replace('.', ',')} kg)`
        : '';
    return `Superalimentação${kg}`;
  }
  if (kind === 'FILTER_DEGRADATION') {
    return 'Degradação do Biofiltro';
  }
  if (kind === 'INTERVENE') {
    return 'Intervenção operacional';
  }
  return kind;
}

/**
 * Returns a concise Portuguese label for chart markers and compact timeline badges.
 */
export function shortKindLabel(kind: string): string {
  return SHORT_KIND_LABELS[kind] ?? 'Evento operacional';
}

/**
 * Maps alert types and telemetry metrics to readable Portuguese RAS domain titles.
 */
export function formatAlertTitle(alertType: string, metric?: string): string {
  if (alertType && ALERT_TYPE_LABELS[alertType]) {
    return ALERT_TYPE_LABELS[alertType];
  }
  if (metric && METRIC_ALERT_LABELS[metric]) {
    return METRIC_ALERT_LABELS[metric];
  }
  const normalized = alertType.trim();
  if (normalized) {
    const words = normalized.replace(/_/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  if (metric && metric.trim()) {
    return `Alerta (${metric.trim()})`;
  }
  return 'Alerta operacional';
}

/**
 * Returns the display unit for a RAS telemetry metric key, or empty string when dimensionless/unknown.
 */
export function formatMetricUnit(metric: string): string {
  return METRIC_UNITS[metric] ?? '';
}
