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

/** Messages a worker sends at once for the order check: many, so two due within a millisecond are likely. */
const MESSAGES = 300;

test('slow mode keeps the engine answers in order', async ({ page }) => {
  await page.goto('./');
  const mode = page.locator('html');
  await expect(mode).toHaveAttribute('data-slow-mode', /^\d+\/\d+$/);
  const engineMs = Number((await mode.getAttribute('data-slow-mode'))?.split('/')[1]);
  test.skip(engineMs === 0, 'E2E_SLOW_ENGINE_MS=0: engine answers are not held back in this run');
  // The app counts on the worker's order (a dialog's "closed" before the next dialog). One timer per answer once let
  // Firefox swap two that were due within a millisecond, and the suite failed for slow mode's sake, not the app's.
  const got = await page.evaluate<number[]>(`new Promise((resolve) => {
    const code = 'for (let i = 0; i < ${MESSAGES}; i++) postMessage(i);';
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const seen = [];
    worker.onmessage = ({ data }) => {
      seen.push(data);
      if (seen.length === ${MESSAGES}) {
        worker.terminate();
        resolve(seen);
      }
    };
  })`);
  expect(got).toEqual(Array.from({ length: MESSAGES }, (_, i) => i));
});
