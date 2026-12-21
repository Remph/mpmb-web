// The Actions card's Edit mode on the SRD reference paladin, with a reaction typed into the sheet by hand
// ("Hellish Rebuke": no source, so no rule text, and nothing else could clear it). A typed row is removed or renamed
// on the sheet; a row MPMB filled from a feature is hidden by the app. All of it stays after a reload.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const PHONE = { width: 390, height: 844 };
const TARGET = 44;
const FIELD_TEXT = 16;
/** Four feature rows, two typed rows and three "+ Own", plus Done: far more than this. */
const MIN_CONTROLS = 5;

/** The paladin as a backup file with two rows typed in, restored on the start page. */
async function openPaladin(page: Page): Promise<void> {
  const day = '2026-12-21T00:00:00.000Z';
  const data = currentCharacter('paladin8-warlock2');
  data.fields['Reaction 3'] = { value: 'Hellish Rebuke' };
  data.fields['Bonus Action 6'] = { value: 'Shield of Faith (old)' };
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [
      {
        meta: {
          id: 'actions-paladin',
          name: 'Test Actions Paladin',
          classes: 'Paladin 8, Warlock 2',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
        },
        data,
      },
    ],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: 'Test Actions Paladin' }).first().click();
  await expect(page.locator('button.badge').first()).toBeVisible({ timeout: STARTUP });
}

const card = (page: Page) => page.locator('section.panel', { has: page.locator('#actions-title') });
const chips = (page: Page, kind: 'bonus' | 'reaction') => card(page).locator(`.group.${kind} .chip:not(.basic)`);

test('actions: a typed row removed, one renamed, a feature hidden and an own reaction, kept after a reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openPaladin(page);
  await expect(chips(page, 'reaction')).toHaveText(['Hellish Rebuke']);

  await card(page).getByRole('button', { name: 'Edit actions' }).click();
  await expect(card(page).getByText('Typed by hand, no rule text')).toHaveCount(2);
  // The stray reaction goes from the sheet.
  await card(page).getByRole('button', { name: 'Remove Hellish Rebuke' }).click();
  await expect(card(page).getByRole('button', { name: 'Remove Hellish Rebuke' })).toHaveCount(0);
  // A typed bonus action renamed; it applies when the box is left.
  const shield = card(page).getByLabel('Name of Shield of Faith (old)');
  await shield.fill('Shield of Faith');
  await shield.press('Tab');
  await expect(card(page).getByRole('button', { name: 'Remove Shield of Faith' })).toBeVisible();
  // A feature's row can only be hidden, and shown again.
  await card(page).getByRole('button', { name: 'Hide Draconic Flight' }).click();
  await expect(card(page).getByRole('button', { name: 'Show Draconic Flight again' })).toBeVisible();
  // An own reaction in the first empty row, renamed.
  await card(page).getByRole('button', { name: '+ Own reaction' }).click();
  const own = card(page).getByLabel('Name of New action');
  await expect(own).toBeFocused();
  await own.fill('Parry');
  await card(page).getByRole('button', { name: 'Done' }).click();
  await expect(card(page).getByRole('button', { name: 'Edit actions' })).toBeFocused();

  const after = async () => {
    await expect(chips(page, 'reaction')).toHaveText(['Parry']);
    await expect(chips(page, 'bonus')).toHaveText(['Lay on Hands', /^Divine Sense/, 'Shield of Faith']);
  };
  await after();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(chips(page, 'reaction')).toHaveText(['Parry'], { timeout: STARTUP });
  await after();
  expect(errors).toEqual([]);
});

test('actions Edit mode on a phone: big enough to tap and type, nothing sideways', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openPaladin(page);
  await card(page).getByRole('button', { name: 'Edit actions' }).click();
  await expect(card(page).locator('li.row')).toHaveCount(5);
  // Page code as a string: the e2e tests have no DOM types.
  const sizes = (await page.evaluate(`[...document.querySelectorAll(
    '.panel li.row input, .panel li.row button, .panel button.own, .panel .foot button')].map((el) => {
      const box = el.getBoundingClientRect();
      return { h: box.height, w: box.width, font: parseFloat(getComputedStyle(el).fontSize), input: el.tagName === 'INPUT' };
    })`)) as { h: number; w: number; font: number; input: boolean }[];
  expect(sizes.length).toBeGreaterThan(MIN_CONTROLS);
  for (const s of sizes) {
    expect(s.h).toBeGreaterThanOrEqual(TARGET);
    expect(s.w).toBeGreaterThanOrEqual(TARGET);
    if (s.input) expect(s.font).toBeGreaterThanOrEqual(FIELD_TEXT);
  }
  expect(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth')).toBe(0);
});
