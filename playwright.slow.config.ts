// Slow mode (`pnpm e2e:slow`): the whole browser test suite on a build that answers late, each test several times.
// Flaky tests showed up only on the deploy's slow runner, after local runs passed (the deploys of #100, #133, #144): a tap
// right after a pick, a load that overwrote a change, a file sent to the start page. Slow mode makes storage and
// engine answers late on purpose (e2e/slow-mode/browser.ts), so such races show up here without spending GitHub
// Actions minutes. It runs periodically and after a failed deploy workflow, not for every pull request (CLAUDE.md).
//
// Settings from the environment:
//   E2E_REPEAT           runs of each test (default 3; or pass --repeat-each, which wins)
//   E2E_SLOW_STORAGE_MS  most delay before an IndexedDB database says it is open (default 1500)
//   E2E_SLOW_ENGINE_MS   most delay of each engine answer (default 250)
//   E2E_WORKERS          browsers at once (default 2: a busier machine is part of being slow, and it halves the time)
import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';
import { PORT } from './e2e/no-guide.ts';

const REPEAT = Number(process.env.E2E_REPEAT ?? 3);
const WORKERS = Number(process.env.E2E_WORKERS ?? 2);
/** Each expect waits twice as long as in `pnpm e2e`: a late answer is the point, a slow-but-correct test isn't a
 * failure. The test's own limit stays: it is already generous, and a stuck run would cost minutes per repeat. */
const SLOWER = 2;

export default defineConfig({
  ...base,
  repeatEach: REPEAT,
  workers: WORKERS,
  expect: { ...base.expect, timeout: (base.expect?.timeout ?? 0) * SLOWER },
  // The suite's own tests plus the check that slow mode is really on.
  testMatch: ['**/*.spec.ts', 'slow-mode/active.slow.ts'],
  // No retries: a test that passes only on its second try is what this run looks for.
  retries: 0,
  // 'list' shows every run; the summary at the end names each test that failed at least once.
  reporter: [['list'], ['json', { outputFile: 'test-results/slow-mode.json' }]],
  outputDir: 'test-results/slow-mode',
  webServer: {
    ...(Array.isArray(base.webServer) ? base.webServer[0] : base.webServer!),
    command: `pnpm exec vite build -c vite.slow.config.ts && pnpm exec vite preview -c vite.slow.config.ts --port ${PORT} --strictPort`,
  },
});
