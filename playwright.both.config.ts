// The browser tests in Firefox and Chrome side by side (`pnpm e2e:both`): the tests of `pnpm e2e` and `pnpm e2e:chrome`
// in one run, on one build and one server.
//
// Each browser still runs one test at a time (`workers` of its project). Two tests at once make the machine busier, so
// a race can show up here that a single browser hides. A test that is red here and green with its browser's own command
// is flaky: report it, the deploy can meet the same race.
import { defineConfig } from '@playwright/test';
import firefox from './playwright.config.ts';
import chrome from './playwright.chrome.config.ts';

const projects = [...(firefox.projects ?? []), ...(chrome.projects ?? [])];

export default defineConfig({
  ...firefox,
  workers: projects.length,
  // Error files in a folder of their own: a run of one browser empties its folder first.
  outputDir: 'test-results/both',
  projects: projects.map((project) => ({ ...project, workers: 1 })),
});
