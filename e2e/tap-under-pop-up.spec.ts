// One of MPMB's pop-ups opens by itself, when the engine's answer comes, maybe in the middle of a tap. The tap must not
// count on the button behind it then: the phone's Steps sheet once opened on top of "What changed" that way and hid it,
// while MPMB waited for its answer.
import { expect, test } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
const PHONE = { width: 360, height: 800 };

test('a pop-up that opens in the middle of a tap gets the tap, not the button behind it', async ({ page }) => {
  await page.setViewportSize(PHONE);
  const answers = await holdableAnswers(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const current = page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: /of 10/ });
  await expect(current).toBeVisible({ timeout: STARTUP });
  await page.getByRole('button', { name: 'Choose a class' }).click();
  await answers.hold();
  // The class list's button whose name starts with "Wizard": "Wizard (SRD 5.2.1)" yes, "Bard" no.
  // Try it: https://regex101.com/?regex=%5EWizard&testString=Wizard%20(SRD%205.2.1)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Wizard/ })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await current.hover();
  await page.mouse.down();
  await answers.letThrough();
  const changes = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await expect(changes).toBeVisible();
  await page.mouse.up();
  await changes.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The next tap counts again.
  await current.click();
  await expect(page.getByRole('dialog', { name: 'Steps' })).toBeVisible();
});
