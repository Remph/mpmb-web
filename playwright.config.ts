// The browser smoke test (`pnpm e2e`): the built app in Firefox, the group's browser, as `pnpm preview`
// serves it (with the live site's headers). Browsers once: `pnpm exec playwright install firefox`.
import { defineConfig, devices } from '@playwright/test';
// Not the 4173 of a `pnpm preview` you may have running yourself.
import { NO_GUIDE, PORT } from './e2e/no-guide.ts';

export default defineConfig({
  testDir: 'e2e',
  // One character at a time: every open character keeps a processor busy while its engine starts, and on a busy
  // machine a few tests meet races they otherwise don't (`pnpm e2e:slow` looks for those, with two at once).
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  // reducedMotion: the app's motion (the hit points counting, the dice tumbling) would make a test that reads a number
  // right after a tap see one on its way. e2e/motion.spec.ts switches it back on and waits for the end values.
  use: {
    baseURL: `http://localhost:${PORT}/`,
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    // The guide's question on the first New character answered "no" (e2e/no-guide.ts).
    storageState: NO_GUIDE,
  },
  projects: [
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    env: {
      // The test build also offers the current sheet as this older version (src/sheet-versions.ts), so the
      // update of a character saved on an older sheet can be tested before MPMB releases a new one.
      VITE_TEST_OLD_VERSION: '24.1.0',
      // And an open Lager asks for changes every half second, not every 5 (src/lager/lager.svelte.ts): the tests
      // wait for such a read many times.
      VITE_LAGER_POLL_MS: '500',
      // The sync and Lager tests answer in place of a service at this address (e2e/fake-service.ts); it is the one
      // the Content-Security-Policy that preview sends (public/.htaccess) lets the page call.
      VITE_SYNC_URL: 'https://sync.remph.de',
    },
    timeout: 180_000,
  },
});
