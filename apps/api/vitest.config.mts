import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Each file starts and stops its own in-memory MongoDB, and many tests create every index
    // first. On a busy machine these take longer than Vitest's defaults (5 s per test, 10 s per
    // hook), which failed files whose assertions had all passed.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
