// MPMB's "What changed" window ("Changes alert") in a test: it comes by itself, some time after what caused it. A tap it
// opens in the middle of doesn't count (src/press.ts), so a test waits for one it knows of before it taps on.
import { expect, type Page } from '@playwright/test';

const whatChanged = (page: Page) => page.getByRole('dialog', { name: 'MPMB says What changed' });
const done = (page: Page) => whatChanged(page).getByRole('button', { name: 'Done', exact: true }).click();

/** Closes the window whenever it comes, as a player would. */
export async function closeWhatChanged(page: Page): Promise<void> {
  await page.addLocatorHandler(whatChanged(page), () => done(page));
}

/** Does what makes MPMB open the window every time, waits for it and closes it. After `closeWhatChanged`. */
export async function untilWhatChanged(page: Page, act: () => Promise<void>): Promise<void> {
  // The handler would close it unseen, and the wait for it would never end.
  await page.removeLocatorHandler(whatChanged(page));
  await act();
  await done(page);
  await expect(whatChanged(page)).toHaveCount(0);
  await closeWhatChanged(page);
}
