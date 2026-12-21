import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['node_modules', 'dist', 'coverage']),
  js.configs.recommended,
  tseslint.configs.strict,
  {
    rules: {
      // This package must stay runtime-agnostic: no React, React Native, Next.js or Node-only APIs.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'next', 'next/*', 'mongodb', 'node:*'],
              message: '@fito/shared must stay pure TypeScript + Zod.',
            },
          ],
        },
      ],
    },
  },
  {
    // Build-time scripts (the USDA food catalogue builder) run in Node, not in the app.
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
    rules: { 'no-restricted-imports': 'off' },
  },
  prettier,
]);
