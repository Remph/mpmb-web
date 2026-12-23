// Typed numbers and the mouse wheel. Chrome counts a focused number box (`type="number"`) up or down when the wheel
// turns over it, so scrolling on after typing an ability score changed it on the sheet. The app's number boxes are text
// boxes with the number keyboard, which no wheel changes.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const STARTUP = 120_000;
/** Two notches of a mouse wheel. */
const WHEEL = 200;

/** Turns the wheel with the pointer over the box and the cursor in it. */
async function wheelOver(page: Page, box: Locator): Promise<void> {
  await box.click();
  await page.mouse.wheel(0, WHEEL);
  await page.mouse.wheel(0, -WHEEL);
  await page.mouse.wheel(0, WHEEL);
}

test('typed ability scores: the wheel changes nothing, and a score keeps to its limits', async ({ page }) => {
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const rail = page.getByRole('navigation', { name: 'Steps' });
  await rail.getByRole('button', { name: /Ability scores/ }).click({ timeout: STARTUP });
  await page.getByRole('button', { name: 'Type in', exact: true }).click();
  const strength = page.getByLabel('Base Strength', { exact: true });
  await strength.fill('14');
  await strength.press('Tab');
  await expect(rail).toContainText('14 · ');

  await wheelOver(page, strength);
  await strength.press('Tab');
  await expect(strength).toHaveValue('14');
  // Longer than a change waits before it goes to MPMB (BATCH_MS in AbilitiesStep.svelte).
  await page.waitForTimeout(1_000);
  await expect(rail).toContainText('14 · ');

  // Over the limit: the highest score there is. No number at all: the score stays as it was.
  await strength.fill('99');
  await strength.press('Tab');
  await expect(strength).toHaveValue('30');
  await strength.fill('lots');
  await strength.press('Tab');
  await expect(strength).toHaveValue('30');
  // MPMB's total stops at 20.
  await expect(rail).toContainText('20 · ');
});
