// A touch keyboard over the page. The test browsers have none, so the part of the screen that can still be seen (the
// visual viewport) is made smaller as a keyboard does it; `svh` and the page's own height stay, as on an iPad.
/* eslint-disable ts-patterns/no-magic-numbers -- screen sizes and places in px */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { beginAnyway, encounter, party } from './dm-prepare.ts';

/** An iPad held sideways, in Safari. */
const SCREEN = { width: 1080, height: 730 };
/** What its keyboard leaves. */
const SEEN = 330;

/** Page code as a string: the e2e types have no DOM. */
const FAKE_VIEWPORT = `(() => {
  const real = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height').get;
  let left = null;
  Object.defineProperty(VisualViewport.prototype, 'height', { get() { return left ?? real.call(this); } });
  window.keyboard = (seen) => {
    left = seen;
    visualViewport.dispatchEvent(new Event('resize'));
  };
})()`;
const keyboard = (page: Page, seen: number | null) => page.evaluate(`keyboard(${String(seen)})`);

const bottomOf = async (what: Locator) => {
  const box = await what.boundingBox();
  return box ? box.y + box.height : Infinity;
};
const topOf = async (what: Locator) => (await what.boundingBox())?.y ?? -Infinity;

test.use({ viewport: SCREEN });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(FAKE_VIEWPORT);
});

test('a window is as high as what is in it, and stays over the keyboard with its buttons', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'Ambush', 'Goblin Warrior');
  await party(page, 'Ana, Bo, Cleo, Dov, Eli, Fay');
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const window = page.getByRole('dialog', { name: 'Initiative' });
  const box = window.getByLabel('Initiative of Fay');
  await box.focus();
  // Not a grid: Safari 26 gives a window laid out as one the screen's height, a new one with each keyboard.
  await expect(window).toHaveCSS('display', 'flex');
  const before = await window.boundingBox();

  await keyboard(page, SEEN);
  await expect.poll(() => bottomOf(window)).toBeLessThanOrEqual(SEEN);
  expect(await topOf(window)).toBeGreaterThanOrEqual(0);
  const begin = window.getByRole('button', { name: 'Begin round 1' });
  expect(await bottomOf(begin)).toBeLessThanOrEqual(SEEN);
  // The box being typed in, near the end of the list, between the title and the buttons.
  await expect.poll(async () => (await bottomOf(box)) <= (await topOf(window.locator('.actions')))).toBe(true);
  expect(await topOf(box)).toBeGreaterThanOrEqual(await bottomOf(window.locator('h2')));

  // The keyboard goes: the window is as before.
  await keyboard(page, null);
  await expect.poll(() => window.boundingBox()).toEqual(before);
});

test('an initiative number low in the order comes up from behind the keyboard', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'Ambush', 'Goblin Warrior');
  await party(page, 'Ana, Bo, Cleo, Dov, Eli, Fay');
  await page.getByRole('button', { name: 'Start the fight' }).click();
  await beginAnyway(page);
  const side = page.locator('.side');
  const last = page.locator('.order .place').last();
  // Scrolled to the page's end, the order stands still at the window's top: scrolling can't bring its end up.
  await page.evaluate('scrollTo(0, 100000)');
  const usual = await topOf(side);
  await last.locator('button.init').click();
  const box = last.locator('input.init');
  await expect(box).toBeFocused();
  expect(await bottomOf(box)).toBeGreaterThan(SEEN);

  await keyboard(page, SEEN);
  await expect.poll(() => bottomOf(box)).toBeLessThanOrEqual(SEEN);
  expect(await topOf(box)).toBeGreaterThanOrEqual(0);

  // Done: the order goes back to its place. Escape, so the row stays where it is: a new number would move it, and the
  // page scrolls along with the focus.
  await box.press('Escape');
  await keyboard(page, null);
  await expect(page.locator('input.init')).toHaveCount(0);
  await expect.poll(async () => Math.abs((await topOf(side)) - usual)).toBeLessThanOrEqual(1);
});

test('a laptop window made lower with the cursor in a box is no keyboard', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'Ambush', 'Goblin Warrior');
  await page.getByLabel('Name', { exact: true }).focus();
  await page.setViewportSize({ width: SCREEN.width, height: SCREEN.height - 200 });
  // Two frames: the answer to the new height comes in the one after it.
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
  await expect(page.locator('html')).toHaveCSS('--seen-height', '');
});
