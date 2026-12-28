// A monster's hit points beyond damage and healing: temporary ones, and a maximum that damage lowers or healing raises,
// on its card and in the order. Made-up names only.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative and hit points the test types in */
import { expect, test, type Page } from '@playwright/test';
import { begin, encounter, party, press } from './dm-prepare.ts';

const card = (page: Page) => page.locator('.main').getByRole('group', { name: /^(Hit points|Trefferpunkte)$/ });
const inOrder = (page: Page, name: string) => page.locator('.order .row').filter({ hasText: name }).locator('.numbers');
const RAISES = 'Raises max HP too';
const LOWERS = 'Lowers max HP too';

/** Types a number into the field that a button of the card opens; `max`: with its switch on. */
async function type(page: Page, opens: string, amount: number, max?: string): Promise<void> {
  await press(card(page), opens);
  const field = page.getByLabel('How much');
  await expect(field).toBeFocused();
  if (max) await card(page).getByRole('switch', { name: max }).click();
  await field.fill(String(amount));
  await field.press('Enter');
  await expect(field).toHaveCount(0);
}

/** A wolf (11 hit points) and an ogre (68), with the ogre's card open. */
async function fight(page: Page): Promise<void> {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The mill', 'Ogre', 'Wolf');
  await party(page, 'Ana');
  await begin(page, { Ogre: 20, Wolf: 10, Ana: 5 });
  await expect(page.locator('.main h2')).toHaveText('Ogre');
}

test('temporary hit points go first, a new number replaces them, and 0 removes them', async ({ page }) => {
  await fight(page);
  await type(page, 'Temp HP', 12);
  await expect(card(page).locator('.temp')).toHaveText('+12 temp');
  await expect(inOrder(page, 'Ogre')).toHaveText('+12 68/68');
  await expect(inOrder(page, 'Wolf')).toHaveText('11/11');

  await type(page, '− Damage', 5);
  await expect(inOrder(page, 'Ogre')).toHaveText('+7 68/68');
  // Over a reload too.
  await page.reload();
  await expect(card(page).locator('.temp')).toHaveText('+7 temp');

  await press(card(page), 'Temp HP');
  await expect(card(page)).toContainText('Replaces the 7 there now');
  await page.getByLabel('How much').fill('4');
  await press(card(page), 'Apply');
  await type(page, '− Damage', 10);
  await expect(inOrder(page, 'Ogre')).toHaveText('62/68');
  await expect(card(page).locator('.temp')).toHaveCount(0);

  await type(page, 'Temp HP', 9);
  await type(page, 'Temp HP', 0);
  await expect(inOrder(page, 'Ogre')).toHaveText('62/68');
});

test('healing raises the maximum and damage lowers it, each until it is taken back', async ({ page }) => {
  await fight(page);
  await type(page, '− Damage', 20);
  await type(page, '+ Heal', 10, RAISES);
  await expect(card(page).locator('.now .sr')).toHaveText('58 of 78 hit points');
  await expect(card(page)).toContainText('Max raised by 10 · normally 68');
  await expect(inOrder(page, 'Ogre')).toHaveText('58/78');

  // The switch is off again the next time.
  await press(card(page), '+ Heal');
  await expect(card(page).getByRole('switch', { name: RAISES })).not.toBeChecked();
  await press(card(page), 'Cancel');
  await type(page, '+ Heal', 99);
  await expect(inOrder(page, 'Ogre')).toHaveText('78/78');

  await press(card(page), 'End the raise, max HP back to 68');
  await expect(inOrder(page, 'Ogre')).toHaveText('68/68');
  await expect(card(page)).not.toContainText('Max raised');
  await expect(card(page)).toBeFocused();

  await type(page, '− Damage', 8, LOWERS);
  await expect(card(page)).toContainText('Max lowered by 8 · normally 68');
  await type(page, '+ Heal', 99);
  await expect(inOrder(page, 'Ogre')).toHaveText('60/60');
  await press(card(page), 'Restore max HP to 68');
  await expect(inOrder(page, 'Ogre')).toHaveText('60/68');

  // The wolf's card is its own, and one whose maximum is gone is slain.
  await page.locator('.order .row').filter({ hasText: 'Wolf' }).click();
  await expect(card(page)).not.toContainText('Max');
  await type(page, '− Damage', 11, LOWERS);
  await expect(card(page)).toContainText('Slain');
});

test('Enter applies the number after a tap on the switch too, and the focus stays in the card', async ({ page }) => {
  await fight(page);
  await press(card(page), '− Damage');
  await page.getByLabel('How much').fill('8');
  const lowers = card(page).getByRole('switch', { name: LOWERS });
  await lowers.press('Space');
  await expect(lowers).toBeChecked();
  await lowers.press('Enter');
  await expect(inOrder(page, 'Ogre')).toHaveText('60/60');
  await expect(card(page)).toBeFocused();

  await press(card(page), 'Temp HP');
  await press(card(page), 'Cancel');
  await expect(card(page)).toBeFocused();
});

test('the card fits a phone in German, with every button a target for a finger', async ({ page }) => {
  await fight(page);
  await type(page, 'Temp HP', 120);
  await type(page, '+ Heal', 1500, RAISES);
  await page.evaluate(() => localStorage.setItem('mpmb-web.lang', 'de'));
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload();

  const fits = async () => {
    const outer = (await card(page).boundingBox())!;
    const parts = await card(page).locator('button, input, .now > *:not(.sr)').all();
    const boxes = await Promise.all(parts.map(async (part) => (await part.boundingBox())!));
    expect(boxes.filter(({ x, width }) => x < outer.x - 1 || x + width > outer.x + outer.width + 1)).toEqual([]);
    const buttons = await card(page).getByRole('button').all();
    const heights = await Promise.all(buttons.map(async (button) => (await button.boundingBox())!.height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
  };
  await expect(card(page)).toContainText('Maximum um 1500 erhöht');
  await fits();
  await press(card(page), '− Schaden');
  await expect(card(page).getByRole('switch', { name: 'Senkt auch das Maximum' })).toBeVisible();
  await fits();
});
