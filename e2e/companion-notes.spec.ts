// A companion's own name, the player's notes about it and its death saves: written in the play view, stored on the
// companion's page of the sheet. The companion here is one entered by hand (a shield guardian): it doesn't come from a
// spell, so at 0 HP it is dying, not gone.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

const STARTUP = 120_000;
/** The wizard's companion page, empty in the reference character. */
const PAGE = 'P4.AScomp.';

async function openGuardian(page: Page): Promise<void> {
  const data = currentCharacter('wizard10-evoker');
  data.fields[`${PAGE}Comp.Desc.Name`] = { value: 'Shield Guardian' };
  data.fields[`${PAGE}Comp.Use.HP.Max`] = { value: '40' };
  await openRestored(page, { id: 'companion-notes', name: 'Test Wizard', classes: 'Wizard 10', data });
  await showCompanion(page, 'Shield Guardian');
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Character and companions' });

async function showCompanion(page: Page, name: string): Promise<void> {
  const companion = bar(page).getByRole('button', { name });
  if (!(await companion.isVisible())) await bar(page).locator('button[aria-expanded]').click();
  await companion.click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('a companion gets a name and notes, and keeps them after a reload', async ({ page }) => {
  await openGuardian(page);
  await page.getByRole('button', { name: 'Rename' }).click();
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toBeFocused();
  await name.fill('Rusty');
  await name.press('Enter');
  await expect(page.getByRole('heading', { name: 'Rusty' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
  await expect(bar(page)).toContainText('Rusty 40/40 HP');

  await page.getByRole('tab', { name: 'Notes' }).click();
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.fill('Waits at the gate.\nHates rain.');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('Hates rain.')).toBeVisible();
  await expect(notes).toBeHidden();
  await expect(page.locator('.top .status')).toHaveText('Saved');

  await page.reload();
  await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: STARTUP });
  await showCompanion(page, 'Rusty');
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByText('Waits at the gate.')).toBeVisible();

  // This page has no creature: without its name it would be an empty page, which the next new companion fills.
  await page.getByRole('button', { name: 'Rename' }).click();
  await name.fill('');
  await name.press('Enter');
  await expect(page.getByRole('heading', { name: 'Rusty' })).toBeVisible();
  await expect(page.getByText('Waits at the gate.')).toBeVisible();
});

test('what was typed last stays with its companion when another page is shown at once', async ({ page }) => {
  await openGuardian(page);
  /** A tap on an iPad presses the button and leaves the cursor in the box. */
  const back = () =>
    bar(page)
      .getByRole('button', { name: 'Back to' })
      .evaluate((button: { click(): void }) => button.click());

  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Rusty');
  await back();
  await expect(page.getByRole('heading', { name: 'Rusty' })).toBeHidden();
  await showCompanion(page, 'Rusty');

  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Waits at the gate.');
  await back();
  // The character's own notes are another field.
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByText('Waits at the gate.')).toBeHidden();
  await showCompanion(page, 'Rusty');
  await page.getByRole('tab', { name: 'Notes' }).click();
  await expect(page.getByText('Waits at the gate.')).toBeVisible();
});

test('a companion at 0 HP ticks its death saves, and healing clears them', async ({ page }) => {
  await openGuardian(page);
  const saves = page.getByRole('group', { name: 'Successes' });
  await expect(saves).toBeHidden();
  const pad = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  await pad.getByRole('button', { name: '4', exact: true }).click();
  await pad.getByRole('button', { name: '0', exact: true }).click();
  await pad.locator('button.hurt').click();

  await saves.getByRole('button', { name: 'Successes 1' }).click();
  await page.getByRole('button', { name: 'Failures 1' }).click();
  await page.getByRole('button', { name: 'Failures 2' }).click();
  await expect(saves.getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Failures' }).getByRole('button', { pressed: true })).toHaveCount(2);

  await page.getByRole('button', { name: 'Heal', exact: true }).click();
  await pad.getByRole('button', { name: '5', exact: true }).click();
  await pad.getByRole('button', { name: 'Heal', exact: true }).click();
  await expect(bar(page)).toContainText('5/40 HP');
  await expect(saves).toBeHidden();
});

test('the menu that changes the creature gives the keyboard back to its button', async ({ page }) => {
  const data = currentCharacter('wizard10-evoker');
  data.fields[`${PAGE}Comp.Race`] = { value: 'Owl' };
  data.fields[`${PAGE}Comp.Desc.Name`] = { value: 'Hoot' };
  await openRestored(page, { id: 'companion-menu', name: 'Test Wizard', classes: 'Wizard 10', data });
  await showCompanion(page, 'Hoot');

  // Another creature, or none as here, gets a new hit points card. Once the button went with it, and its focus too.
  const options = page.getByRole('button', { name: 'Companion options' });
  await options.focus();
  await options.press('Enter');
  await page.getByRole('menuitem', { name: 'Reset this companion page' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Empty page' })).toBeVisible();
  await expect(options).toBeFocused();
});
