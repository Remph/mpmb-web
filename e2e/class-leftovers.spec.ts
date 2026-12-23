// A character saved with features of a class it no longer has: opening it takes them out, and only them.
import { expect, test } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
/** As MPMB writes it for a Barbarian, before an add-on script brought another book. */
const LEFTOVER =
  "#◆ Danger Sense# (Barbarian 2, SRD'24 29)\r" +
  'I have Advantage on Dexterity saving throws unless I have the Incapacitated condition.';
/** The player's own, in the same form. */
const OWN = '#◆ Lucky Coin# (Barbarian 2)\rMy coin always lands on its edge.';

test('the old class’s features are gone when the character opens', async ({ page }) => {
  const day = '2026-12-21T00:00:00.000Z';
  const data = currentCharacter('paladin8-warlock2');
  const features = String(data.fields['Class Features']?.value);
  data.fields['Class Features'] = { value: `${LEFTOVER}\r${OWN}\r\r${features}` };
  const meta = {
    id: 'switched',
    name: 'Test Switched Paladin',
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
  await page.getByRole('link', { name: 'Test Switched Paladin' }).first().click();
  await expect(page.locator('button.badge').first()).toBeVisible({ timeout: STARTUP });
  await page.getByRole('tab', { name: 'Features', exact: true }).click();
  await expect(page.getByText('Lucky Coin').first()).toBeVisible();
  await expect(page.getByText('Lay on Hands').first()).toBeVisible();
  await expect(page.getByText('Danger Sense')).toHaveCount(0);
});
