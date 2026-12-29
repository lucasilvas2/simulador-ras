import type { RunSummaryResponse, SummaryMetrics } from '../api/types';
import {
  classifyDissolvedOxygen,
  classifyFeedConversion,
  type RasStatus,
} from './rasThresholds';

const PRESET_LABELS: Record<string, string> = {
  STABLE: 'Cenário Base',
  'preset-base': 'Cenário Base',
  POWER_OUTAGE: 'Queda de Energia',
  'preset-blackout': 'Queda de Energia',
  OVERSTOCKING_CARRYING_CAPACITY: 'Superdensidade',
  'preset-overstocking': 'Superdensidade',
  OVERFEEDING: 'Superalimentação',
  'preset-overfeeding': 'Superalimentação',
};

const CUSTOM_SCENARIO_LABEL = 'Cenário Personalizado';

/**
 * Maps technical preset keys (backend enums or legacy frontend IDs) to user-friendly Portuguese labels.
 */
export function formatPresetLabel(presetId: string | null): string {
  if (!presetId) {
    return CUSTOM_SCENARIO_LABEL;
  }
  return PRESET_LABELS[presetId] ?? CUSTOM_SCENARIO_LABEL;
}

/**
 * Formats an ISO timestamp as "DD/MM HH:mm" in UTC, returning "—" when invalid.
 */
export function formatRunDateTime(isoDate: string): string {
  if (!isoDate || !isoDate.trim()) {
    return '—';
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const hours = String(parsed.getUTCHours()).padStart(2, '0');
  const minutes = String(parsed.getUTCMinutes()).padStart(2, '0');
  return `${day}/${month} ${hours}:${minutes}`;
}

/**
 * Formats simulated duration in minutes as "Xh" for exact hour multiples >= 60, "X min" otherwise, or "—" when null.
 */
export function formatRunDuration(minutes: number | null): string {
  if (minutes === null) {
    return '—';
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `${minutes / 60}h`;
  }
  return `${minutes} min`;
}

/**
 * Returns the trimmed custom run name when present, or a readable "<Cenário> · <DD/MM HH:mm>" fallback.
 */
export function formatRunDisplayName(
  run: Pick<RunSummaryResponse, 'name' | 'presetId' | 'createdAt'>
): string {
  const customName = run.name?.trim();
  if (customName) {
    return customName;
  }
  return `${formatPresetLabel(run.presetId)} · ${formatRunDateTime(run.createdAt)}`;
}

/**
 * Formats a concise, UUID-free label for comparison selectors.
 */
export function formatRunSelectLabel(
  run: Pick<
    RunSummaryResponse,
    'name' | 'presetId' | 'createdAt' | 'totalSimulatedMinutes'
  >
): string {
  const parts: string[] = [];
  const customName = run.name?.trim();
  if (customName) {
    parts.push(customName);
  }
  parts.push(formatPresetLabel(run.presetId));
  parts.push(formatRunDateTime(run.createdAt));
  if (run.totalSimulatedMinutes !== null) {
    parts.push(formatRunDuration(run.totalSimulatedMinutes));
  }
  return parts.join(' · ');
}

/**
 * Classifies overall run health from summary metrics using canonical RAS thresholds.
 */
export function classifyRunStatus(metrics: SummaryMetrics | null): RasStatus {
  if (!metrics) {
    return 'WARNING';
  }
  const odStatus = classifyDissolvedOxygen(metrics.minOdMgL);
  const fcrStatus = classifyFeedConversion(metrics.finalFcr);
  if (
    odStatus === 'CRITICAL' ||
    fcrStatus === 'CRITICAL' ||
    metrics.criticalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 95
  ) {
    return 'CRITICAL';
  }
  if (
    odStatus === 'WARNING' ||
    fcrStatus === 'WARNING' ||
    metrics.totalAlertsCount > 0 ||
    metrics.finalSurvivalPct < 98
  ) {
    return 'WARNING';
  }
  return 'STABLE';
}
