// Holds the engine's answers back, for tests that need one to arrive at a chosen moment. The app hears its worker
// (src/worker/start.ts) through onmessage.
import type { Page } from '@playwright/test';

/** Page code: answers wait while `window.__hold` is true, and come in their order once `__letThrough` is called. */
const HOLD_ANSWERS = `{
  const real = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
  const waiting = [];
  window.__letThrough = () => { window.__hold = false; waiting.splice(0).forEach((answer) => answer()); };
  Object.defineProperty(Worker.prototype, 'onmessage', { ...real, set(fn) {
    real.set.call(this, (event) => {
      if (window.__hold) waiting.push(() => fn.call(this, event));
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
    hold: async () => void (await page.evaluate('window.__hold = true')),
    letThrough: async () => void (await page.evaluate('window.__letThrough()')),
  };
}
