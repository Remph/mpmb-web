// Waits until the app's own values of a character (marks, effects: what never goes into the PDF) are in the browser's
// storage. The page shows them at once and its "Saved" doesn't wait for them, so only the storage can tell that a reload
// will find them.
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** The values of the only character, as text. A string: the e2e tests are type-checked without the DOM's types. */
const KEPT = `new Promise((resolve, reject) => {
  const open = indexedDB.open('mpmb-web');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const all = open.result.transaction('meta').objectStore('meta').getAll();
    all.onsuccess = () => {
      open.result.close();
      resolve(JSON.stringify(all.result.map((meta) => meta.homebrew ?? {})));
    };
  };
})`;

/** Call before a reload that has to find the value again: `"acEdge":"dis"`. */
export async function kept(page: Page, value: string): Promise<void> {
  await expect.poll(() => page.evaluate(KEPT)).toContain(value);
}
