// The number pad with a keyboard: type a number and Enter applies it, but Enter on a button reached with Tab is that
// button's own. In a browser because only a real page moves the focus and turns Enter into a button's click.
import { expect, test } from '@playwright/test';
import { currentCharacter, CURRENT_SHEET } from './reference.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;

test('Enter applies the typed damage, but not from Cancel, the delete key or a digit', async ({ page }) => {
  const day = '2026-11-14T00:00:00.000Z';
  const meta = { id: 'pad', name: 'Test Wizard', classes: '', species: '', addOns: { files: [], manual: false } };
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [{ meta: { ...meta, created: day, updated: day }, data: currentCharacter('wizard10-evoker') }],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: /Test Wizard/ }).click();
  const damage = page.getByRole('button', { name: 'Damage', exact: true });
  await expect(damage).toBeEnabled({ timeout: STARTUP });
  const hp = page.locator('.numbers .now');
  const full = Number(await hp.textContent());
  const pad = page.getByRole('dialog', { name: 'Take damage' });
  const display = pad.getByRole('status', { name: 'Amount' });
  const tabTo = async (name: string) => {
    const button = pad.getByRole('button', { name, exact: true });
    const tries = Array.from({ length: 20 });
    await tries.reduce<Promise<void>>(async (before) => {
      await before;
      if (!(await button.evaluate((el) => el.matches(':focus')))) await page.keyboard.press('Tab');
    }, Promise.resolve());
    await expect(button).toBeFocused();
  };

  // Typed, then changed their mind.
  await damage.click();
  await page.keyboard.type('5');
  await tabTo('Cancel');
  await page.keyboard.press('Enter');
  await expect(pad).toBeHidden();
  await expect(hp).toHaveText(String(full));

  // Digits and the delete key pressed with Enter do what they say.
  await damage.click();
  await tabTo('7');
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('7');
  await tabTo('Delete last digit');
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('0');
  // The browser's own shortcuts (Ctrl+1: the first tab) type nothing.
  await page.keyboard.press('Control+1');
  await page.keyboard.press('Alt+1');
  await expect(display).toHaveText('0');
  await pad.getByRole('button', { name: 'Cancel' }).click();

  // Typed or tapped, then Enter: applied.
  await damage.click();
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await expect(pad).toBeHidden();
  await expect(hp).toHaveText(String(full - 5));
  await damage.click();
  await pad.getByRole('button', { name: '2', exact: true }).click();
  await page.keyboard.press('Enter');
  await expect(pad).toBeHidden();
  await expect(hp).toHaveText(String(full - 5 - 2));
});
