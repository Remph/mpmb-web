// The engine worker starts from a hidden frame (src/worker/start.ts), and something else on the page may take that frame
// away, as a browser extension can: the next sheet still opens, and the page doesn't wait for good.
import { expect, test } from '@playwright/test';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;

test('a sheet opens after the frame its engine starts from was taken off the page', async ({ page }) => {
  await page.goto('./');
  const sources = page.getByRole('dialog', { name: 'Source selection' });
  await page.getByRole('button', { name: 'New character' }).click();
  await sources.getByRole('button', { name: 'Apply' }).click({ timeout: STARTUP });
  await expect(page.getByRole('navigation', { name: 'Steps' })).toBeVisible({ timeout: STARTUP });
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.evaluate(`document.querySelector('iframe').remove()`);

  // Another sheet, without a reload: the page still knows the frame that is gone.
  await page.evaluate(`location.hash = '#/'`);
  await page.getByRole('button', { name: 'New character' }).click();
  await expect(sources.getByRole('button', { name: 'Apply' })).toBeVisible({ timeout: STARTUP });
});
