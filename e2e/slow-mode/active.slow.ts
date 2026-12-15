// Slow mode's own check (only in `pnpm e2e:slow`): the build has the script and it holds storage back. Without it a
// green slow run would only mean the suite passed at normal speed.
import { expect, test } from '@playwright/test';

/** Databases opened for the check. Each waits between 0 and the maximum, so one alone may come quickly. */
const OPENS = 8;

test('slow mode is on: databases say they are open late', async ({ page }) => {
  await page.goto('./');
  const mode = page.locator('html');
  await expect(mode).toHaveAttribute('data-slow-mode', /^\d+\/\d+$/);
  const storageMs = Number((await mode.getAttribute('data-slow-mode'))?.split('/')[0]);
  test.skip(storageMs === 0, 'E2E_SLOW_STORAGE_MS=0: storage is not held back in this run');
  // As a string: this file is checked with Node's types, which have no IndexedDB.
  const waits = await page.evaluate<number[]>(`Promise.all(Array.from({ length: ${OPENS} }, (_, i) =>
    new Promise((resolve, reject) => {
      const start = performance.now();
      const request = indexedDB.open('mpmb-web-slow-mode-check-' + i);
      request.addEventListener('success', () => {
        request.result.close();
        resolve(performance.now() - start);
      });
      request.addEventListener('error', () => reject(request.error));
    })))`);
  // All eight under a quarter of the maximum by chance: about 1 in 65,000.
  expect(Math.max(...waits)).toBeGreaterThanOrEqual(storageMs / 4);
});
