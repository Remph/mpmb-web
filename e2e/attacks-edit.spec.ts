// The Attacks card's Edit mode: order, names, to hit and damage by hand on the SRD
// reference paladin (+2 Halberd +8 / 1d10+4, Breath Weapon). Typed numbers go into MPMB's blue boxes, so MPMB still
// works the rows out; the order is MPMB's own Move up/down. All of it stays after a reload.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const PHONE = { width: 390, height: 844 };
const TARGET = 44;
const FIELD_TEXT = 16;
/** Two rows of arrows and boxes, plus Done: far more than this. */
const MIN_CONTROLS = 5;

/** The paladin as a backup file, restored on the start page. */
async function openPaladin(page: Page): Promise<void> {
  await openRestored(page, {
    id: 'edit-paladin',
    name: 'Test Edit Paladin',
    classes: 'Paladin 8, Warlock 2',
    data: currentCharacter('paladin8-warlock2'),
  });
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

test('attacks: a late answer from MPMB leaves the number being typed alone', async ({ page }) => {
  const answers = await holdableAnswers(page);
  await openPaladin(page);
  await card(page).getByRole('button', { name: 'Edit attacks' }).click();
  const halberd = card(page).locator('li.row').first();
  const hit = halberd.getByLabel('To hit');
  await answers.hold();
  await hit.fill('+9');
  await hit.press('Tab');
  // Back in the box, showing the +9 just typed, before MPMB's answer to it is there.
  await hit.fill('lots');
  await answers.letThrough();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(hit).toHaveValue('lots');
  await hit.press('Tab');
  await expect(halberd.getByRole('alert')).toHaveText('Type a number, like +7.');
  await expect(hit).toHaveValue('+9');
  // A number typed the same way counts.
  await answers.hold();
  await hit.fill('+10');
  await hit.press('Tab');
  await hit.fill('+12');
  await answers.letThrough();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await hit.press('Tab');
  await expect(halberd.getByText('your extra: +4 to hit')).toBeVisible();
  await expect(hit).toHaveValue('+12');
});

test('attacks: a second number typed before MPMB answered the first counts from the first', async ({ page }) => {
  const answers = await holdableAnswers(page);
  await openPaladin(page);
  await card(page).getByRole('button', { name: 'Edit attacks' }).click();
  const halberd = card(page).locator('li.row').first();
  const hit = halberd.getByLabel('To hit');
  const damage = halberd.getByLabel('Damage');
  const saved = page.getByText('Saved', { exact: true });
  const type = async (box: typeof hit, ...texts: string[]) => {
    await answers.hold();
    for (const text of texts) {
      await box.fill(text);
      await box.press('Tab');
    }
    await answers.letThrough();
    await expect(saved).toBeVisible();
  };
  await type(hit, '+9', '+10');
  await expect(hit).toHaveValue('+10');
  await expect(halberd.getByText('your extra: +2 to hit')).toBeVisible();
  // Back to the number MPMB still shows, while the change away from it is on its way.
  await type(hit, '+12', '+10');
  await expect(hit).toHaveValue('+10');
  await expect(halberd.getByText('your extra: +2 to hit')).toBeVisible();
  await type(damage, '2d6+5', '1d10+7');
  await expect(damage).toHaveValue('1d10+7');
  await expect(halberd.getByText('your extra: +2 to hit, +3 damage')).toBeVisible();
  // The same number written in another way changes nothing, and the box shows it as MPMB writes it.
  await hit.fill('10');
  await hit.press('Tab');
  await expect(hit).toHaveValue('+10');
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
