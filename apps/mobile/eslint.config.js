const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier');

module.exports = defineConfig([
  globalIgnores(['node_modules/*', 'android/*', 'ios/*', '.expo/*', 'dist/*', 'coverage/*']),
  expoConfig,
  {
    // Design-system rule: colours come from src/theme tokens, never raw hex literals.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/theme/**', '**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'Use a colour token from @/theme instead of a hex literal.',
        },
      ],
    },
  },
  {
    // UI kit must stay free of business logic and feature code.
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*', '@/lib/*', '@fito/shared'],
              message: 'src/ui may import only from @/theme and other ui modules.',
            },
          ],
        },
      ],
    },
  },
  {
    // Features expose a public surface through index.ts; do not reach into another feature.
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*/*'],
              message: 'Import features through their index (e.g. @/features/dashboard).',
            },
          ],
        },
      ],
    },
  },
  prettier,
]);
