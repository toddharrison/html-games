import { defineConfig } from 'vitest/config';

/** `npm run sweep`: the slow, run-by-hand tests (SPEC 17.6), kept out of `npm test` by their `.sweep.ts` names. */
export default defineConfig({
  test: {
    include: ['tests/**/*.sweep.ts'],
    environment: 'node',
    testTimeout: 0,
    disableConsoleIntercept: true,
  },
});
