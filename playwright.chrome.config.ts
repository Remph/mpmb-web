// The browser tests in Chrome (`pnpm e2e:chrome`): the same files as `pnpm e2e`, which runs them in Firefox. The two
// don't always do the same: Chrome says `change` and `blur` for a text box that is taken off the page, turns a number
// box with the mouse wheel, and has storage that Firefox doesn't.
//
// The browser once: `pnpm exec playwright install --no-shell chromium`. That is the full Chromium (`channel`), not
// Playwright's small headless one: the small one rounds letter widths, so a label that fits looks cut off.
import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.ts';

export default defineConfig({
  ...base,
  outputDir: 'test-results/chrome',
  projects: [
    {
      name: 'chrome',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 1440, height: 900 },
        reducedMotion: 'reduce',
      },
    },
  ],
});
