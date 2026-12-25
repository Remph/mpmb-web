// The browser's Back and Forward while the character still saves: leaving waits for the save, and the page must end up
// where the address says, whichever way the player went meanwhile.
import { expect, test, type Page } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

const STARTUP = 120_000;
const ID = 'back-paladin';
/** The name on its sheet. */
const NAME = 'Test Paladin / Warlock';

const heading = (page: Page) => page.getByRole('heading', { level: 1, name: NAME });
const list = (page: Page) => page.getByRole('button', { name: 'New character' });
const address = (page: Page) => page.evaluate<string>('location.hash');

/** The paladin opened from the start page, with a change whose save waits for the engine. */
async function savingPaladin(page: Page) {
  const answers = await holdableAnswers(page);
  await openRestored(page, {
    id: ID,
    name: NAME,
    classes: 'Paladin 8, Warlock 2',
    data: currentCharacter('paladin8-warlock2'),
  });
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await answers.hold();
  await page.getByRole('button', { name: /Inspiration/ }).click();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  return answers;
}

/** Back or Forward, once the app has heard of it. */
async function go(page: Page, by: -1 | 1): Promise<void> {
  await page.evaluate(`new Promise((resolve) => {
    addEventListener('hashchange', () => setTimeout(resolve), { once: true });
    history.go(${by});
  })`);
}

test('Back, then Forward during a save: the character is on screen, with the change', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const answers = await savingPaladin(page);
  await go(page, -1);
  await go(page, 1);
  await answers.letThrough();
  expect(await address(page)).toBe(`#/character/${ID}`);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: STARTUP });
  await expect(heading(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /Inspiration/ })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Back, Forward and Back again during a save: the start page stays', async ({ page }) => {
  const answers = await savingPaladin(page);
  await go(page, -1);
  await go(page, 1);
  await go(page, -1);
  await answers.letThrough();
  await expect(list(page)).toBeVisible();
  // An opening nobody wants any more would show within this time: the character is in the storage already.
  await page.waitForTimeout(2_000);
  await expect(heading(page)).toHaveCount(0);
  await expect(list(page)).toBeVisible();
  // And it opens as usual.
  await page.getByRole('link', { name: NAME }).click();
  await expect(heading(page)).toBeVisible({ timeout: STARTUP });
});

test('from the game master’s area back to a character still saving: the character is on screen', async ({ page }) => {
  const answers = await savingPaladin(page);
  await page.evaluate("location.hash = '#/dm/encounters'");
  await expect.poll(() => address(page)).toBe('#/dm/encounters');
  await go(page, -1);
  await answers.letThrough();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: STARTUP });
  await expect(heading(page)).toBeVisible();
});
