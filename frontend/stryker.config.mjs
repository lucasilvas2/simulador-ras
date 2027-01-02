/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  packageManager: 'npm',
  reporters: ['progress', 'clear-text'],
  testRunner: 'vitest',
  coverageAnalysis: 'perTest',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  mutate: [
    'src/shared/domain/**/*.ts',
    'src/shared/api/client.ts',
    'src/features/configuration/validation.ts',
    'src/features/live-run/utils/**/*.ts',
    '!src/features/live-run/utils/tankCanvasRenderer.ts',
    '!src/**/*.test.ts',
  ],
  thresholds: {
    high: 80,
    low: 60,
    break: 60,
  },
};
