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

// The app starts its engine worker from a hidden frame, which has a Worker of its own (src/worker/start.ts).
const PLACES = {
  'the page': 'Promise.resolve(window)',
  'a hidden frame': `new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.srcdoc = '<p></p>';
    frame.onload = () => resolve(frame.contentWindow);
    document.body.append(frame);
  })`,
};
for (const [place, scope] of Object.entries(PLACES))
  test(`slow mode holds the answers of a worker started in ${place} back, in order`, async ({ page }) => {
    await page.goto('./');
    const mode = page.locator('html');
    await expect(mode).toHaveAttribute('data-slow-mode', /^\d+\/\d+$/);
    const engineMs = Number((await mode.getAttribute('data-slow-mode'))?.split('/')[1]);
    test.skip(engineMs === 0, 'E2E_SLOW_ENGINE_MS=0: engine answers are not held back in this run');
    // The app counts on the worker's order (a dialog's "closed" before the next dialog). One timer per answer once let
    // Firefox swap two that were due within a millisecond, and the suite failed for slow mode's sake, not the app's.
    const { got, wait } = await page.evaluate<{
      got: number[];
      wait: number;
    }>(`${scope}.then((from) => new Promise((resolve) => {
    const code = 'for (let i = 0; i < ${MESSAGES}; i++) postMessage(i);';
    const start = performance.now();
    const worker = new from.Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const seen = [];
    worker.onmessage = ({ data }) => {
      seen.push(data);
      if (seen.length === ${MESSAGES}) {
        worker.terminate();
        resolve({ got: seen, wait: performance.now() - start });
      }
    };
  }))`);
    expect(got).toEqual(Array.from({ length: MESSAGES }, (_, i) => i));
    // The last of so many waits about as long as the maximum.
    expect(wait).toBeGreaterThanOrEqual(engineMs / 2);
  });
