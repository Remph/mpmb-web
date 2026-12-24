// A background with a variant, which only add-on scripts bring: with the variant on the sheet, the background itself can
// be picked again in Build.
import { expect, test } from '@playwright/test';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;

/** Made up for this test. */
const SCRIPT = `var iFileName = "Fence.js";
AddBackgroundVariant("criminal", "fence", {
  regExpSearch : /fence/i,
  name : "Fence",
  source : ["HB", 0],
});`;

test('a background’s variant is picked, then the background itself again', async ({ page }) => {
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  const sources = page.getByRole('dialog', { name: 'Source selection' });
  await sources.getByRole('button', { name: 'Apply' }).click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page.getByRole('button', { name: /Add-on scripts/ }).click();
  await page
    .locator('dialog[open] input[type=file]')
    .setInputFiles({ name: 'fence.js', mimeType: 'text/javascript', buffer: Buffer.from(SCRIPT) });
  await page.locator('dialog[open]').getByRole('button', { name: 'Apply', exact: true }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'OK', exact: true }).click({ timeout: STARTUP });
  await sources.getByRole('button', { name: 'Apply' }).click({ timeout: STARTUP });

  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page.getByRole('button', { name: /Build character/ }).click();
  await page
    .getByRole('button', { name: /Background/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^Criminal/ }).click();
  const variants = page.getByRole('group', { name: 'Variant' });
  await variants.getByRole('button', { name: 'Fence' }).click();
  await page.getByRole('button', { name: 'Take Fence' }).click();
  await expect(page.locator('.on-sheet')).toBeVisible();
  await expect(variants.getByRole('button', { name: 'Fence' })).toHaveAttribute('aria-pressed', 'true');

  await variants.getByRole('button', { name: 'Criminal' }).click();
  await expect(variants.getByRole('button', { name: 'Criminal' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Take Criminal' }).click();
  await expect(page.locator('.on-sheet')).toBeVisible();
  await expect(variants.getByRole('button', { name: 'Criminal' })).toHaveAttribute('aria-pressed', 'true');
});
