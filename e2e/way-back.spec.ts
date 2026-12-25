// The way back from a window to the menu that opened it: the Sheet menu's windows, those the play view shows for it,
// the sheet colour inside Look, and the start page's Settings on a phone. The X still closes for good.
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
