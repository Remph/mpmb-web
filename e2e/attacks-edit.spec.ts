// The Attacks card's Edit mode: order, names, to hit and damage by hand on the SRD
// reference paladin (+2 Halberd +8 / 1d10+4, Breath Weapon). Typed numbers go into MPMB's blue boxes, so MPMB still
// works the rows out; the order is MPMB's own Move up/down. All of it stays after a reload.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const PHONE = { width: 390, height: 844 };
const TARGET = 44;
const FIELD_TEXT = 16;
/** Two rows of arrows and boxes, plus Done: far more than this. */
const MIN_CONTROLS = 5;

/** The paladin as a backup file, restored on the start page. */
async function openPaladin(page: Page): Promise<void> {
  const day = '2026-12-16T00:00:00.000Z';
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [
      {
        meta: {
          id: 'edit-paladin',
          name: 'Test Edit Paladin',
          classes: 'Paladin 8, Warlock 2',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
        },
        data: currentCharacter('paladin8-warlock2'),
      },
    ],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: 'Test Edit Paladin' }).first().click();
  await expect(page.locator('button.badge').first()).toBeVisible({ timeout: STARTUP });
}

const card = (page: Page) => page.locator('section.panel', { has: page.locator('#attacks-title') });
const names = (page: Page) => card(page).locator('.attack .name');
const typedNames = (page: Page) =>
  card(page)
    .locator('li.row input.name')
    .evaluateAll((els) => els.map((el) => (el as unknown as { value: string }).value));

test('attacks: typed to hit and damage, a new order and an own attack, kept after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openPaladin(page);
  await expect(names(page)).toHaveText(['+2 Halberd', 'Breath Weapon']);

  await card(page).getByRole('button', { name: 'Edit attacks' }).click();
  const halberd = card(page).locator('li.row').first();
  // A typed to hit: MPMB's +8 becomes +9, with +1 in the blue to-hit box.
  const hit = halberd.getByLabel('To hit');
  await hit.fill('+9');
  await hit.press('Tab');
  await expect(halberd.getByText('your extra: +1 to hit')).toBeVisible();
  await expect(hit).toHaveValue('+9');
  // A typed damage: other dice and a bigger number.
  const damage = halberd.getByLabel('Damage');
  await damage.fill('2d6+5');
  await damage.press('Tab');
  await expect(halberd.getByText(/\+1 damage/)).toBeVisible();
  await expect(damage).toHaveValue('2d6+5');
  // Words it can't use: the box shows MPMB's numbers again and says why.
  await hit.fill('lots');
  await hit.press('Tab');
  await expect(halberd.getByRole('alert')).toHaveText('Type a number, like +7.');
  await expect(hit).toHaveValue('+9');

  // Breath Weapon to the top; the focus goes with it.
  await card(page).getByRole('button', { name: 'Move Breath Weapon up' }).click();
  await expect.poll(() => typedNames(page)).toEqual(['Breath Weapon', '+2 Halberd']);
  await expect(card(page).getByRole('button', { name: 'Move Breath Weapon down' })).toBeFocused();

  // An own attack in the first empty row, renamed.
  await card(page).getByRole('button', { name: '+ Own attack' }).click();
  const own = card(page).locator('li.row input.name').nth(2);
  await expect(own).toHaveValue('New attack');
  await expect(own).toBeFocused();
  await own.fill('Tail Slap');
  await card(page).getByRole('button', { name: 'Done' }).click();
  await expect(card(page).getByRole('button', { name: 'Edit attacks' })).toBeFocused();

  await expect(names(page)).toHaveText(['Breath Weapon', '+2 Halberd', 'Tail Slap']);
  await expect(card(page).locator('.attack').nth(1).locator('button.badge')).toHaveText(['+9', /2d6\+5/]);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.reload();
  await expect(names(page)).toHaveText(['Breath Weapon', '+2 Halberd', 'Tail Slap'], { timeout: STARTUP });
  await expect(card(page).locator('.attack').nth(1).locator('button.badge')).toHaveText(['+9', /2d6\+5/]);
  expect(errors).toEqual([]);
});

/** Page code: the engine's answers wait while `window.__hold` is true, and come in their order once it is false. */
const HOLD_ANSWERS = `{
  const real = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
  const waiting = [];
  window.__letThrough = () => { window.__hold = false; waiting.splice(0).forEach((answer) => answer()); };
  Object.defineProperty(Worker.prototype, 'onmessage', { ...real, set(fn) {
    real.set.call(this, (event) => {
      if (window.__hold) waiting.push(() => fn.call(this, event));
      else fn.call(this, event);
    });
  } });
}`;

test('attacks: a late answer from MPMB leaves the number being typed alone', async ({ page }) => {
  await page.addInitScript(HOLD_ANSWERS);
  await openPaladin(page);
  await card(page).getByRole('button', { name: 'Edit attacks' }).click();
  const halberd = card(page).locator('li.row').first();
  const hit = halberd.getByLabel('To hit');
  await page.evaluate('window.__hold = true');
  await hit.fill('+9');
  await hit.press('Tab');
  // Back in the box, showing the +9 just typed, before MPMB's answer to it is there.
  await hit.fill('lots');
  await page.evaluate('window.__letThrough()');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(hit).toHaveValue('lots');
  await hit.press('Tab');
  await expect(halberd.getByRole('alert')).toHaveText('Type a number, like +7.');
  await expect(hit).toHaveValue('+9');
  // A number typed the same way counts.
  await page.evaluate('window.__hold = true');
  await hit.fill('+10');
  await hit.press('Tab');
  await hit.fill('+12');
  await page.evaluate('window.__letThrough()');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await hit.press('Tab');
  await expect(halberd.getByText('your extra: +4 to hit')).toBeVisible();
  await expect(hit).toHaveValue('+12');
});

test('attacks: a tap on an arrow that leaves the cursor in the box: the number stays with its attack', async ({
  page,
}) => {
  await openPaladin(page);
  await card(page).getByRole('button', { name: 'Edit attacks' }).click();
  const hit = card(page).locator('li.row').first().getByLabel('To hit');
  await hit.fill('+9');
  // As on an iPad: the button gets the tap and the box keeps the focus. (Playwright's own click moves the focus.)
  await card(page)
    .getByRole('button', { name: 'Move +2 Halberd down' })
    .evaluate((button: { click: () => void }) => button.click());
  await expect.poll(() => typedNames(page)).toEqual(['Breath Weapon', '+2 Halberd']);
  const moved = card(page).locator('li.row').nth(1);
  await expect(moved.getByText('your extra: +1 to hit')).toBeVisible();
  await expect(moved.getByLabel('To hit')).toHaveValue('+9');
  await expect(hit).toHaveValue('+0');
  await expect(card(page).locator('li.row').first().getByText('your extra')).toHaveCount(0);
});

test('attacks Edit mode on a phone: big enough to tap and type, nothing sideways', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openPaladin(page);
  await card(page).getByRole('button', { name: 'Edit attacks' }).click();
  await expect(card(page).locator('li.row')).toHaveCount(2);
  // Page code as a string: the e2e tests have no DOM types. The setup chip keeps its own 44 px tap area around it
  // (AttackSetup, ::after), so it is left out here.
  const sizes = (await page.evaluate(`[...document.querySelectorAll(
    '.panel li.row input, .panel li.row button:not(.chip), .panel .foot button')].map((el) => {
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
