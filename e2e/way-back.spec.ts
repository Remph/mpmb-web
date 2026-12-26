// The way back from a window to the menu that opened it: the Sheet menu's windows, those the play view shows for it,
// the sheet colour inside Look, MPMB's own windows, and the start page's Settings on a phone. The X still closes for good.
import { expect, test, type Page } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

const PALADIN = { name: 'Brannoc', data: currentCharacter('paladin8-warlock2') };

const back = (page: Page, to: string) => page.getByRole('dialog').getByRole('button', { name: `Back to ${to}` });

test('every window of the Sheet menu leads back to the entry it was opened from', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await openRestored(page, PALADIN);
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  const open = page.getByRole('button', { name: /Sheet menu/ });
  await open.click();

  for (const name of [
    /^Print/,
    /^Fill MPMB PDF/,
    /^Companion/,
    /^Add-on scripts/,
    /^Sheet colour/,
    /^Earlier save/,
    /^Look/,
    /^Homebrew rules/,
    /^About/,
  ]) {
    const entry = menu.getByRole('button', { name });
    await entry.click();
    await expect(menu).toBeHidden();
    await back(page, 'Sheet menu').click();
    await expect(entry).toBeFocused();
    await expect(entry).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('dialog')).toHaveCount(1);
  }

  // Look's own window for the sheet colour goes back one step at a time.
  await menu.getByRole('button', { name: /^Look/ }).click();
  const change = page.getByRole('dialog', { name: 'Look' }).getByRole('button', { name: 'Change' });
  await change.click();
  await back(page, 'Look').click();
  await expect(change).toBeFocused();
  await expect(change).toBeInViewport({ ratio: 1 });
  await back(page, 'Sheet menu').click();
  await expect(menu).toBeVisible();

  // The X closes for good, and the ☰ then opens the menu at its top again.
  await menu.getByRole('button', { name: /^About/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await expect(menu.getByRole('button', { name: /^Build/ })).toBeInViewport({ ratio: 1 });
});

test('Escape closes for good, before and after a way back, and the ☰ has the focus again', async ({ page }) => {
  await openRestored(page, PALADIN);
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  const open = page.getByRole('button', { name: /Sheet menu/ });
  await open.click();
  for (const name of [/^Print/, /^Companion/, /^About/]) {
    await menu.getByRole('button', { name }).click();
    await expect(back(page, 'Sheet menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await open.click();
    await menu.getByRole('button', { name }).click();
    await back(page, 'Sheet menu').click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(open).toBeFocused();
    await open.click();
  }
});

test('a double click on the arrow only goes back, not on into the entry under it', async ({ page }) => {
  await openRestored(page, PALADIN);
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  // On a laptop the menu's Level up and Companion lie where these two windows have their arrow.
  for (const name of [/^Sheet colour/, /^Earlier save/]) {
    await menu.getByRole('button', { name }).click();
    await back(page, 'Sheet menu').dblclick();
    await expect(menu).toBeVisible();
    // A click that went through would have opened its window by then.
    await page.waitForTimeout(300);
    await expect(menu).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(1);
  }
  // The entry under the arrow still answers a click of its own.
  await menu.getByRole('button', { name: /^Companion/ }).click();
  await expect(back(page, 'Sheet menu')).toBeVisible();
});

/** What MPMB's full menu holds, each opening a window of MPMB's. */
const FULL_MENU = [
  'Add Extra Materials',
  'Reset',
  'Source Material',
  'Class Selection',
  'Auto/Manual',
  'Weight',
  'Ability Scores',
  'Spells Options',
  'Unit System',
];

for (const place of ['play', 'build'] as const) {
  test(`MPMB's own windows lead back to the menu's entry too, from the ${place} view`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await openRestored(page, PALADIN);
    const menu = page.getByRole('dialog', { name: 'Sheet menu' });
    const open = page.getByRole('button', { name: /Sheet menu/ });
    await open.click();
    if (place === 'build') {
      await menu.getByRole('button', { name: /^Build/ }).click();
      await open.click();
    }
    for (const name of [/^Sources/, /^Carried weight/, /^Spell sheet/, /^Start over/]) {
      const entry = menu.getByRole('button', { name });
      await entry.click();
      await expect(menu).toBeHidden();
      await back(page, 'Sheet menu').click();
      await expect(entry).toBeFocused();
      await expect(entry).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('dialog')).toHaveCount(1);
    }

    // The full menu is open again, at the entry the player comes from.
    const full = menu.locator('details.full');
    await full.locator('summary').click();
    await expect(full.getByRole('button')).toHaveText(FULL_MENU);
    for (const name of FULL_MENU) {
      const entry = full.getByRole('button', { name, exact: true });
      await entry.click();
      await expect(menu).toBeHidden();
      await back(page, 'Sheet menu').click();
      await expect(entry).toBeFocused();
      await expect(entry).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('dialog')).toHaveCount(1);
    }

    // The X closes for good, and the ☰ then opens the menu at its top, the full one folded.
    await full.getByRole('button', { name: 'Weight', exact: true }).click();
    await expect(back(page, 'Sheet menu')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await open.click();
    await expect(full).not.toHaveAttribute('open');
  });
}

test("the arrow leads out of MPMB's menus one step at a time, and leaves the sheet as it was", async ({ page }) => {
  await openRestored(page, { name: 'Wizard', data: currentCharacter('wizard10-evoker') });
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await menu.getByRole('button', { name: /^Spell sheet/ }).click();

  const spells = page.getByRole('dialog', { name: 'Spell sheet' });
  const complete = spells.getByRole('menuitem', { name: /^Replace Spell Sheets with 'Complete'/ });
  await complete.click();
  await expect(complete).toBeHidden();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
  await back(page, 'Spell sheet').click();
  await expect(complete).toBeFocused();

  // MPMB's question after a pick has the arrow too; it says No.
  await spells.getByRole('menuitem', { name: /^Delete the last page/ }).click();
  await expect(page.getByText(/This can't be undone/)).toBeVisible();
  await back(page, 'Sheet menu').click();
  await expect(menu.getByRole('button', { name: /^Spell sheet/ })).toBeFocused();
  await menu.getByRole('button', { name: /^Spell sheet/ }).click();
  await spells.getByRole('menuitem', { name: /^Delete the last page/ }).click();
  // The page is still there to delete.
  await expect(page.getByText(/This can't be undone/)).toBeVisible();
});

test("the arrow of a window that MPMB's Class Selection opens leads there, and Class Selection keeps its own", async ({
  page,
}) => {
  await openRestored(page, PALADIN);
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  const classes = page.getByRole('dialog', { name: /Class selection/ });
  const sources = page.getByRole('dialog', { name: /Source selection/ });
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await menu.locator('details.full summary').click();
  const entry = menu.getByRole('button', { name: 'Class Selection', exact: true });
  await entry.click();
  await classes.getByRole('button', { name: /^Change Available Classes/ }).click();
  await expect(sources).toBeVisible();
  await back(page, 'Sheet menu').click();
  await expect(classes).toBeVisible();
  await back(page, 'Sheet menu').click();
  await expect(entry).toBeFocused();

  // Its X closes for good, also after the arrow led here.
  await entry.click();
  await classes.getByRole('button', { name: /^Change Available Classes/ }).click();
  await expect(sources).toBeVisible();
  await back(page, 'Sheet menu').click();
  await classes.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The menu would have opened again once MPMB's scripts were done.
  await expect(page.locator('.top .status:not(.busy)')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test("a double click on an arrow of MPMB's windows only goes back", async ({ page }) => {
  await openRestored(page, PALADIN);
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  for (const name of [/^Sources/, /^Carried weight/, /^Spell sheet/, /^Start over/]) {
    await menu.getByRole('button', { name }).click();
    await back(page, 'Sheet menu').dblclick();
    await expect(menu).toBeVisible();
    // A click that went through would have opened its window by then.
    await page.waitForTimeout(300);
    await expect(menu).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(1);
  }
});

test("MPMB's windows opened from the page have no way back to a menu", async ({ page }) => {
  await openRestored(page, PALADIN);
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Build/ })
    .click();
  await page
    .getByRole('button', { name: /Sources/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(back(page, 'Sheet menu')).toHaveCount(0);
});

test('a companion window opened from the page has no way back to a menu', async ({ page }) => {
  await openRestored(page, PALADIN);
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page.getByRole('button', { name: /^Companion/ }).click();
  await expect(back(page, 'Sheet menu')).toBeVisible();
  // With a first companion the page has a button of its own for the next one.
  await page.getByRole('dialog').getByText('Empty page').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add empty page' }).click();
  await page.getByRole('button', { name: /^1 companion/ }).click();
  await page.getByRole('button', { name: '+ Companion' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(back(page, 'Sheet menu')).toHaveCount(0);
});

test("the start page's Settings on a phone get the way back too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();
  for (const name of [/^Homebrew rules/, /^Look/]) {
    const entry = page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name });
    await entry.click();
    await back(page, 'Settings').click();
    await expect(entry).toBeFocused();
  }
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});
