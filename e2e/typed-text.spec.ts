// Text typed into a box is saved without leaving the box: a reload or the browser's Back once took
// everything typed since the last tap outside it, while the top bar said "Saved".
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { encounterStored } from './dm-prepare.ts';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

const STARTUP = 120_000;
const ID = 'typed-text';

/** Restores the reference wizard from a backup and opens its Notes tab. */
async function openNotes(page: Page): Promise<void> {
  const day = '2026-11-14T00:00:00.000Z';
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [
      {
        meta: {
          id: ID,
          name: 'Test Wizard',
          classes: 'Wizard 10',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
        },
        data: currentCharacter('wizard10-evoker'),
      },
    ],
  };
  await page.goto('./');
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page
    .getByRole('dialog', { name: 'Restore backup?' })
    .getByRole('button', { name: 'Restore' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: /Test Wizard/ }).click();
  await page.locator('.tiles').first().waitFor({ timeout: STARTUP });
}

/** The notes as a text box: an empty field shows it at once, a filled one after Edit. */
async function notesBox(page: Page) {
  await page.getByRole('tab', { name: 'Notes' }).click();
  const box = page.getByRole('textbox', { name: 'Notes', exact: true });
  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  await expect(box.or(edit)).toBeVisible();
  if (await edit.isVisible()) await edit.click();
  return box;
}

test('typed notes are saved a moment later, with the cursor still in the box', async ({ page }) => {
  await openNotes(page);
  const box = await notesBox(page);
  const status = page.locator('header.top .status');
  await expect(status).toHaveText('Saved');
  await box.click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('Camp at the river ');
  await expect(status).toHaveText('Not saved yet');
  await expect(status).toHaveText('Saved');
  // The save came back into the sheet; the next word goes where the cursor was, after the space.
  await page.keyboard.type('bend. ');
  await expect(box).toHaveValue(/^Camp at the river bend\. /);
  await expect(status).toHaveText('Not saved yet');
  await expect(status).toHaveText('Saved');

  await page.reload();
  await page.locator('.tiles').first().waitFor({ timeout: STARTUP });
  await expect(await notesBox(page)).toHaveValue(/^Camp at the river bend\. /);
});

test('the top bar keeps its height on an upright iPad, whatever it says about saving', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openNotes(page);
  const box = await notesBox(page);
  const bar = page.locator('header.top');
  /** Around the width where the bar's buttons just fit into the first row, which depends on the character. */
  const heights = async (): Promise<(number | undefined)[]> => {
    const found: (number | undefined)[] = [];
    for (const width of [820, 860, 900, 940]) {
      await page.setViewportSize({ width, height: 1180 });
      found.push((await bar.boundingBox())?.height);
    }
    return found;
  };
  await expect(bar.locator('.status')).toHaveText('Saved');
  const saved = await heights();
  await box.click();
  await page.keyboard.type('Camp ');
  await expect(bar.locator('.status')).toHaveText('Not saved yet');
  expect(await heights()).toEqual(saved);
});

/** What the page threw meanwhile. An error in the app shows as a red note, but the text may be kept all the same. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test("the browser's Back right after typing keeps the text", async ({ page }) => {
  const errors = pageErrors(page);
  await openNotes(page);
  const box = await notesBox(page);
  await box.click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('Typed before Back. ');
  await page.goBack();
  await page.getByRole('link', { name: /Test Wizard/ }).click();
  await page.locator('.tiles').first().waitFor({ timeout: STARTUP });
  await expect(await notesBox(page)).toHaveValue(/^Typed before Back\. /);
  expect(errors).toEqual([]);
});

test("a name typed in Build and the browser's Back: the character has it", async ({ page }) => {
  const errors = pageErrors(page);
  await openNotes(page);
  await page.goto(`./#/character/${ID}/build`);
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('Renamed Wizard');
  await page.goBack();
  await expect(page.locator('.top h1')).toHaveText('Renamed Wizard');
  await expect(page.locator('header.top .status')).toHaveText('Saved');
  await page.reload();
  await expect(page.locator('.top h1')).toHaveText('Renamed Wizard', { timeout: STARTUP });
  expect(errors).toEqual([]);
});

test("an encounter's name and notes are saved while the game master types", async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  // Its own address first: Back goes to the list, not out of the app.
  await encounterStored(page);
  await page.getByLabel('Name', { exact: true }).fill('Ambush at the ford ');
  await page.getByLabel('Notes', { exact: true }).fill('Two archers in the trees');
  // The list beside it shows the name once it is stored; the box keeps the space for the next word.
  await expect(page.getByRole('link', { name: /Ambush at the ford/ })).toBeVisible();
  await page.goBack();
  await page.goForward();
  await expect(page.getByLabel('Notes', { exact: true })).toHaveValue('Two archers in the trees');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Ambush at the ford');
});

/**
 * A tap as on an iPad: the button gets it, and the cursor stays in the box. (Playwright's own click moves the focus,
 * and leaving the box saves it.)
 */
const tapOnly = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).evaluate((button: { click: () => void }) => button.click());

test('a tap that leaves the cursor in the box: the text goes to the page it was typed on', async ({ page }) => {
  const errors = pageErrors(page);
  await openNotes(page);
  await page.getByRole('tab', { name: 'Notes' }).click();
  const shown = page.getByRole('region', { name: /^Notes page/ });
  await page.getByRole('button', { name: 'Notes page 2', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('#page-left').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('Second page. ');
  await tapOnly(page, 'Notes page 1');
  await expect(shown.locator('#page-title')).toHaveText('Notes page 1');
  await expect(page.locator('header.top .status')).toHaveText('Saved');
  await expect(shown).not.toContainText('Second page.');
  await page.getByRole('button', { name: 'Notes page 2', exact: true }).click();
  await expect(shown).toContainText('Second page.');
  expect(errors).toEqual([]);
});

test('an attack edited, then a tap on another tab that leaves the cursor in the box: the number is kept', async ({
  page,
}) => {
  const errors = pageErrors(page);
  await openNotes(page);
  await page.getByRole('tab', { name: 'Combat' }).click();
  await page.getByRole('button', { name: 'Edit attacks' }).click();
  const names = page.locator('li.row input.name');
  await names.first().fill('Walking Stick');
  await page.getByRole('tab', { name: 'Notes' }).evaluate((tab: { click: () => void }) => tab.click());
  await expect(names).toHaveCount(0);
  await expect(page.locator('header.top .status')).toHaveText('Saved');
  await page.getByRole('tab', { name: 'Combat' }).click();
  await expect(page.locator('.attack').first()).toContainText('Walking Stick');
  expect(errors).toEqual([]);
});

test('an encounter deleted right after typing in it stays deleted', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Ambush at the ford');
  await page.getByLabel('Notes', { exact: true }).click();
  await page.keyboard.type('Two archers');
  await tapOnly(page, 'Delete encounter');
  await tapOnly(page, 'Delete');
  await expect(page.getByText('No encounters yet')).toBeVisible();
  await expect(page.getByRole('link', { name: /Ambush at the ford/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: '+ New' })).toBeVisible();
  await expect(page.getByText('No encounters yet')).toBeVisible();
  await expect(page.getByRole('link', { name: /Ambush at the ford/ })).toHaveCount(0);
});
