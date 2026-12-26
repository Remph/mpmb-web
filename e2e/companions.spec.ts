// Find Steed in a real browser (the companion page stays after the spell ends): "+ Companion" opens the window that
// lists what the sheet's lists offer, the app's SRD Otherworldly Steed fills a companion page through MPMB's own
// menu, at 0 HP it is gone, and casting the spell again brings it back at full hit points with the name
// and notes the player gave it.
import { expect, test } from '@playwright/test';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;

test('a steed is summoned, disappears at 0 HP and comes back when cast again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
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
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  const window = page.getByRole('dialog', { name: 'Add a companion' });
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page.getByRole('button', { name: /^Companion/ }).click();
  await expect(window.getByRole('group', { name: 'Steed (Find Steed spell)' })).toBeVisible({ timeout: STARTUP });
  await expect(window.getByRole('group', { name: 'Familiar (Find Familiar spell)' })).toBeVisible();
  await window.getByText('Otherworldly Steed', { exact: true }).click();
  // A new character has no spell slots: the spell's own level is the one to pick.
  await expect(
    window.getByRole('radiogroup', { name: 'Spell slot level' }).getByRole('radio', { name: '2', exact: true }),
  ).toBeChecked();
  await expect(window.getByText('AC 12 · HP 25 · Speed')).toBeVisible();
  await window.getByRole('button', { name: 'Add Otherworldly Steed' }).click();

  // MPMB asks which creature type the steed is.
  const question = page.getByRole('dialog').filter({ hasText: 'Celestial' });
  await question.getByText('Fey', { exact: true }).click();
  await question.getByRole('button', { name: 'OK' }).click();

  const bar = page.getByRole('navigation', { name: 'Character and companions' });
  await expect(bar).toContainText('Otherworldly Steed 25/25 HP', { timeout: STARTUP });
  await expect(page.getByRole('heading', { name: 'Otherworldly Steed' })).toBeVisible();
  await expect(page.getByText('Steed · Large Fey')).toBeVisible();
  // Its attack rolls on the dice card, like the character's own.
  await page.getByRole('button', { name: /^Roll Otherworldly Slam damage 1d8\+2/ }).click();
  await expect(
    page.getByRole('region', { name: 'Dice roll' }).getByRole('heading', { name: 'Otherworldly Slam damage' }),
  ).toBeVisible();
  // Another of the steed's tabs closes the card, as the character's tabs do.
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByRole('region', { name: 'Dice roll' })).toBeHidden();
  // Its own name and notes stay when the spell is cast again.
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Afraid of bridges.');
  await page.getByRole('button', { name: 'Add name' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Juniper');
  await page.getByRole('textbox', { name: 'Name', exact: true }).press('Enter');
  await expect(bar).toContainText('Juniper 25/25 HP');
  await expect(page.getByText('Otherworldly Steed · Steed · Large Fey')).toBeVisible();
  await page.getByRole('tab', { name: 'Combat' }).click();

  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  const pad = page.getByRole('dialog');
  await pad.getByRole('button', { name: '3', exact: true }).click();
  await pad.getByRole('button', { name: '0', exact: true }).click();
  await pad.locator('button.hurt').click();
  await expect(bar).toContainText('Juniper gone');
  await expect(page.getByText('Gone: it disappeared at 0 HP.')).toBeVisible();

  await page.getByRole('button', { name: 'Cast Find Steed again' }).click();
  const again = page.getByRole('dialog', { name: 'Cast Find Steed again' });
  await expect(again.getByRole('radio', { name: /Otherworldly Steed/ })).toBeChecked();
  await again.getByRole('button', { name: 'Summon (25 HP)' }).click();
  await question.getByText('Celestial', { exact: true }).click();
  await question.getByRole('button', { name: 'OK' }).click();
  await expect(bar).toContainText('Juniper 25/25 HP', { timeout: STARTUP });
  await expect(page.getByText('Steed · Large Celestial')).toBeVisible();
  await expect(page.getByText('Otherworldly Slam')).toBeVisible();
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByText('Afraid of bridges.')).toBeVisible();

  // The page shown stands out from the bar, which has a tinted ground of its own.
  await bar.locator('button[aria-expanded]').click();
  const shown = bar.getByRole('button', { name: /^Juniper/, pressed: true });
  await expect(shown).toBeVisible();
  const barGround = await page.evaluate("getComputedStyle(document.querySelector('nav.bar')).backgroundColor");
  await expect(shown).not.toHaveCSS('background-color', String(barGround));
  expect(errors).toEqual([]);
});
