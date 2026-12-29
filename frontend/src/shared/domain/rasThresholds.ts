export type RasStatus = 'STABLE' | 'WARNING' | 'CRITICAL';

/**
 * Classifies dissolved oxygen (mg/L) according to canonical RAS tilapia thresholds:
 * - >= 5.0 mg/L: STABLE
 * - 3.0 to 4.99 mg/L: WARNING
 * - < 3.0 mg/L: CRITICAL
 */
export function classifyDissolvedOxygen(doMgL: number): RasStatus {
  if (doMgL >= 5.0) {
    return 'STABLE';
  }
  if (doMgL >= 3.0) {
    return 'WARNING';
  }
  return 'CRITICAL';
}

/**
 * Classifies feed conversion ratio (CA):
 * - <= 1.3: STABLE
 * - <= 1.5: WARNING
 * - > 1.5: CRITICAL
 */
export function classifyFeedConversion(ca: number): RasStatus {
  if (ca <= 1.3) {
    return 'STABLE';
  }
  if (ca <= 1.5) {
    return 'WARNING';
  }
  return 'CRITICAL';
}
