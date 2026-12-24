// Preparing an encounter without fighting the page: new rows wait to be typed over, the focus goes on when one is
// deleted, coins are one number, and the windows that pick things keep their size. Made-up names only.
/* eslint-disable ts-patterns/no-magic-numbers -- the gold the test types in */
import { expect, test, type Page } from '@playwright/test';
import { begin, encounter, encounterStored, go, party, press } from './dm-prepare.ts';

const treasure = (page: Page) => page.locator('.treasure > li');
const terrain = (page: Page) => page.getByRole('region', { name: 'Terrain' });

test('a new encounter, treasure or terrain is typed over at once', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await press(page, '+ New');
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toBeFocused();
  await page.keyboard.type('The mill');
  await expect(name).toHaveValue('The mill');

  await press(page, '+ Add treasure');
  await expect(treasure(page).getByLabel('What')).toBeFocused();
  await page.keyboard.type('Bell');
  await press(page, '+ Add treasure');
  await expect(treasure(page).last().getByLabel('What')).toBeFocused();
  await page.keyboard.type('Rope');
  await press(page, '+ Add treasure');
  await page.keyboard.type('Lamp');
  await expect(treasure(page).last().getByLabel('What')).toHaveValue('Lamp');

  await press(page, '+ Add terrain');
  await expect(terrain(page).getByLabel('What', { exact: true })).toBeFocused();
  await page.keyboard.type('Rising water');
  await expect(terrain(page).getByLabel('What', { exact: true })).toHaveValue('Rising water');

  // Deleted: on to the next row's ×, the last one's, then the button that adds one.
  await press(page, 'Remove Rope');
  await expect(page.getByRole('button', { name: 'Remove Lamp' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Remove Bell' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '+ Add treasure' })).toBeFocused();
  await press(page, 'Remove Rising water');
  await expect(page.getByRole('button', { name: '+ Add terrain' })).toBeFocused();

  await page.reload();
  await expect(name).toHaveValue('The mill');
  await expect(name).not.toBeFocused();
});

test('coins are one number, also when it was typed as the name', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The mill', 'Wolf');
  await party(page, 'Ana');
  await press(page, '+ Add treasure');
  await page.keyboard.type('250');
  const row = treasure(page);
  await row.getByLabel('Kind').selectOption('coins');
  const amount = row.getByLabel('How much');
  await expect(amount).toHaveValue('250');
  await expect(row.getByLabel('What')).toHaveCount(0);
  await expect(row.getByLabel('How many')).toHaveCount(0);

  await amount.fill('1,250 gp');
  await amount.press('Tab');
  await expect(amount).toHaveValue('1250');
  // Not an amount: the box shows again what counts.
  await amount.fill('a purse');
  await amount.press('Tab');
  await expect(amount).toHaveValue('1250');
  await expect(page.getByRole('button', { name: 'Remove 1250 Gold' })).toBeVisible();

  // Something with a number in its name isn't an amount; its name comes back with the kind.
  await press(page, '+ Add treasure');
  await page.keyboard.type('3 rubies');
  await row.last().getByLabel('Kind').selectOption('coins');
  await expect(row.last().getByLabel('How much')).toHaveValue('1');
  await expect(row.last()).toContainText('What: 3 rubies');
  await row.last().getByLabel('Kind').selectOption('material');
  await expect(row.last().getByLabel('What')).toHaveValue('3 rubies');

  await row.first().getByLabel('Where from').selectOption('');
  await begin(page, { Ana: 20, Wolf: 5 });
  await expect(page.getByRole('region', { name: 'Loot pile' }).locator('li')).toContainText('1250 Gold');
});

test('the windows that pick monsters and items keep their size', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await press(page, '+ New');
  await press(page, '+ Add monsters');
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  const search = picker.getByLabel('Search');
  const open = (await picker.boundingBox())!;
  const at = (await search.boundingBox())!;
  await search.fill('goblin');
  await expect(picker.getByRole('button', { name: 'Add Goblin Boss' })).toBeVisible();
  expect(await picker.boundingBox()).toEqual(open);
  expect(await search.boundingBox()).toEqual(at);
  await search.fill('nothing is called that');
  await expect(picker).toContainText('No monster matches.');
  expect(await picker.boundingBox()).toEqual(open);
  // The search stays while the list scrolls under it.
  await search.fill('');
  await picker.getByRole('button', { name: /^Add / }).last().scrollIntoViewIfNeeded();
  await expect(search).toBeInViewport();
  await press(picker, 'Done');

  // The items are read the first time: the same window waits for them.
  await press(page, '+ From the list');
  const items = page.getByRole('dialog', { name: 'Choose a magic item' });
  const first = (await items.boundingBox())!;
  await items.evaluate((window) => ((window as unknown as { seen: boolean }).seen = true));
  await expect(items.locator('.option-row').first()).toBeVisible();
  expect(await items.boundingBox()).toEqual(first);
  expect(await items.evaluate((window) => (window as unknown as { seen?: boolean }).seen)).toBe(true);
  await items.getByRole('searchbox').fill('cloak of protection');
  await items.getByRole('button', { name: /^Cloak of Protection/ }).click();
  await expect(treasure(page).getByLabel('What')).toHaveValue('Cloak of Protection');
});

test('a part of a session takes a second encounter, and tells the unnamed ones apart', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await press(page, '+ New');
  await encounterStored(page);
  await press(page, '+ Add monsters');
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('Wolf');
  await press(picker, 'Add Wolf');
  await press(picker, 'Add Wolf');
  await press(picker, 'Done');
  await encounter(page, 'The mill', 'Goblin Warrior');

  await go(page, 'Session');
  await press(page, '+ Session');
  await press(page, 'Done');
  await press(page, '+ Encounter here');
  await press(page, 'The mill');
  await expect(page.getByRole('button', { name: '+ Encounter here' })).toBeFocused();
  await press(page, '+ Encounter here');
  await press(page, 'New encounter · 2 × Wolf');
  await expect(page.locator('.encounter .what a')).toHaveText(['The mill', 'New encounter']);
});
