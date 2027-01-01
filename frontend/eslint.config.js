import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

const createFeatureRestriction = (forbiddenFeatures) => ({
  files: ['src/features/*/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: forbiddenFeatures.map((feature) => ({
          group: [`**/features/${feature}/**`, `**/features/${feature}`],
          message: `Cross-feature imports are forbidden: do not import from features/${feature}.`,
        })),
      },
    ],
  },
});

export default tseslint.config(
  { ignores: ['dist', '.vite', 'coverage', '.stryker-tmp'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/features/**', '**/app/**'],
              message: 'shared/ must never import from features/ or app/.',
            },
          ],
        },
      ],
    },
  },
  {
    ...createFeatureRestriction(['live-run', 'results', 'methodology']),
    files: ['src/features/configuration/**/*.{ts,tsx}'],
  },
  {
    ...createFeatureRestriction(['configuration', 'results', 'methodology']),
    files: ['src/features/live-run/**/*.{ts,tsx}'],
  },
  {
    ...createFeatureRestriction(['configuration', 'live-run', 'methodology']),
    files: ['src/features/results/**/*.{ts,tsx}'],
  },
  {
    ...createFeatureRestriction(['configuration', 'live-run', 'results']),
    files: ['src/features/methodology/**/*.{ts,tsx}'],
  }
);
