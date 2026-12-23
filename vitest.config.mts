import { defineConfig } from 'vitest/config';

/** Unit tests for the framework's own logic. Playwright specs under tests/ are run by `playwright test`, not here. */
export default defineConfig({
  test: {
    include: ['support/**/*.test.ts', 'scripts/**/*.test.ts', 'config/**/*.test.ts', '.github/scripts/**/*.test.mjs'],
    environment: 'node',
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['support/**/*.ts', 'config/**/*.ts', 'scripts/**/*.ts'],
      exclude: ['**/*.test.ts', 'support/fixtures/**', 'support/pages/**'],
    },
  },
});
