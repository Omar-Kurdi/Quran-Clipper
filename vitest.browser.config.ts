import { defineConfig } from 'vitest/config';

/**
 * The studio used in a real browser, start to finish: `npm run test:browser`.
 *
 * Apart from `npm run verify`, which needs no build, no network and no
 * aligner. See tests/browser/servers.ts for what these run against.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/browser/**/*.test.ts'],
    globalSetup: ['tests/browser/servers.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    maxWorkers: 3,
  },
});
