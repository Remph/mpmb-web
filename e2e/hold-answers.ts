// Holds the engine's answers back, for tests that need one to arrive at a chosen moment. The app hears its worker
// (src/worker/start.ts) through onmessage. The worker is started from a hidden frame, which has a Worker of its own: the
// page code runs in every frame, and they share what is held through the page itself.
import type { Page } from '@playwright/test';

/** Page code: answers wait while the page's `__hold` is true, and come in their order once `__letThrough` is called. */
const HOLD_ANSWERS = `{
  const real = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
  const page = window.top;
  const waiting = (page.__waiting ??= []);
  page.__heard ??= 0;
  page.__letThrough ??= () => { page.__hold = false; waiting.splice(0).forEach((answer) => answer()); };
  Object.defineProperty(Worker.prototype, 'onmessage', { ...real, set(fn) {
    page.__heard++;
    real.set.call(this, (event) => {
      if (page.__hold) waiting.push(() => fn.call(this, event));
      else fn.call(this, event);
    });
  } });
}`;

/** Call before the first `goto`. `hold` keeps every answer back from now on, `letThrough` hands them on. */
export async function holdableAnswers(
  page: Page,
): Promise<{ hold: () => Promise<void>; letThrough: () => Promise<void> }> {
  await page.addInitScript(HOLD_ANSWERS);
  return {
    hold: async () => {
      // Without a worker heard this way, the test would pass at normal speed and hold nothing.
      if (!(await page.evaluate('window.__hold = window.__heard > 0')))
        throw new Error('no engine worker to hold back');
    },
    letThrough: async () => void (await page.evaluate('window.__letThrough()')),
  };
}
