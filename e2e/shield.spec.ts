// The Shield row in Build: a magic item's shield can be taken off and swapped for another one, also for one with
// less AC, which MPMB doesn't put on by itself. On the SRD reference paladin (AC 18 without a shield).
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const PHONE = { width: 390, height: 844 };

/** The paladin carrying a +2 shield (on) and a Spellguard Shield, as a backup restored on the start page. */
async function openBuild(page: Page): Promise<void> {
  const day = '2026-12-21T00:00:00.000Z';
  const data = currentCharacter('paladin8-warlock2');
  data.fields['Extra.Magic Item 5'] = { value: 'Shield, +1, +2, or +3 (+2 Shield)' };
  data.fields['Extra.Magic Item 6'] = { value: 'Spellguard Shield' };
  data.fields['AC Shield Bonus Description'] = { value: '+2 Shield' };
  data.fields['AC Shield Bonus'] = { value: '4' };
  const meta = {
    id: 'shield-paladin',
    name: 'Test Shield Paladin',
    classes: 'Paladin 8, Warlock 2',
    species: '',
    addOns: { files: [], manual: false },
    created: day,
    updated: day,
  };
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [{ meta, data }],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: 'Test Shield Paladin' }).first().click();
  await expect(page.locator('button.badge').first()).toBeVisible({ timeout: STARTUP });
  await page.getByRole('button', { name: 'Sheet menu' }).click();
  await page.getByRole('button', { name: /Build character/ }).click();
}

const card = (page: Page) => page.locator('section', { has: page.locator('#armour-title') }).last();
const ac = (page: Page) => card(page).getByLabel(/^Armour class/);
const row = (page: Page) => card(page).locator('.field').nth(1);

test('a magic shield comes off, and a weaker one goes on', async ({ page }) => {
  await openBuild(page);
  await page
    .getByRole('button', { name: /Armour & weapons/ })
    .first()
    .click();
  await expect(row(page).getByRole('button').first()).toHaveText(/\+2 Shield\s*\+4 AC/, { timeout: STARTUP });

  await row(page).getByRole('button', { name: 'Take shield off' }).click();
  await expect(row(page).getByRole('button')).toHaveText([/No shield\s*Choose a shield/]);
  await expect(ac(page)).toContainText('18');
  // The ✕ is gone; the focus stays in the row.
  await expect(row(page).getByRole('button')).toBeFocused();

  await row(page).getByRole('button').first().click();
  const list = page.getByRole('dialog', { name: 'Choose a shield' });
  await list.getByRole('button', { name: /Spellguard Shield/ }).click();
  await expect(row(page).getByRole('button').first()).toHaveText(/Spellguard Shield\s*\+2 AC/);
  await expect(ac(page)).toContainText('20');

  // A plain shield takes the bonus chosen above the list.
  await row(page).getByRole('button').first().click();
  await expect(list.getByRole('button', { name: /Spellguard Shield/ })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: '+1', exact: true }).click();
  await list.getByRole('button', { name: /^\+1 Shield/ }).click();
  await expect(row(page).getByRole('button').first()).toHaveText(/\+1 Shield\s*\+3 AC/);
  await expect(ac(page)).toContainText('21');
});

test('the Shield row on a phone keeps its ✕ beside the name', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openBuild(page);
  await page.locator('button.current[aria-haspopup="dialog"]').click();
  await page
    .getByRole('button', { name: /Armour & weapons/ })
    .last()
    .click();
  const name = await row(page).getByRole('button').first().boundingBox();
  const off = await row(page).getByRole('button', { name: 'Take shield off' }).boundingBox();
  expect(off!.y).toBeLessThan(name!.y + name!.height);
  expect(off!.x + off!.width).toBeLessThanOrEqual(PHONE.width);
});
