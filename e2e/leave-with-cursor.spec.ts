// The browser's Back with the cursor still in a box. Boxes that apply when the player leaves them (coins, gear, ability
// scores, the attacks' numbers) once dropped what was just typed: Firefox says nothing for a box taken off the page, and
// Chrome says it when the character is closed already. Each is kept now, once, on the character it was typed on.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { encounterStored } from './dm-prepare.ts';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

const STARTUP = 120_000;
const MENU = 10_000;
const DAY = '2026-12-16T00:00:00.000Z';
type Reference = Parameters<typeof currentCharacter>[0];

/** Restores reference characters from a backup; each has its name as its id. */
async function restore(page: Page, characters: Record<string, Reference>): Promise<void> {
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: DAY,
    sheet: CURRENT_SHEET,
    characters: Object.entries(characters).map(([name, reference]) => ({
      meta: {
        id: name,
        name,
        classes: '',
        species: '',
        addOns: { files: [], manual: false },
        created: DAY,
        updated: DAY,
      },
      data: currentCharacter(reference),
    })),
  };
  // MPMB says what a new level or score changes, also while the character closes.
  const alert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(alert, async () => {
    await alert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await page.goto('./');
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page
    .getByRole('dialog', { name: 'Restore backup?' })
    .getByRole('button', { name: 'Restore' })
    .click({ timeout: STARTUP });
  await expect(page.getByRole('link', { name: Object.keys(characters)[0] })).toBeVisible();
}

/** Opens a place by its address, as a link would, and waits until its character is ready. */
async function go(page: Page, hash: string): Promise<void> {
  await page.evaluate(`location.hash = ${JSON.stringify(hash)}`);
  await expect(page.locator('header.top .status')).toHaveText('Saved', { timeout: STARTUP });
}

/** Types over what a box holds, key by key, and leaves the cursor in it. */
async function typeInto(page: Page, box: Locator, text: string): Promise<void> {
  await box.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
}

/** Back to the start page: once it shows, the character is closed and saved. */
async function back(page: Page): Promise<void> {
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Who are you playing?' })).toBeVisible({ timeout: STARTUP });
}

/** A tap that leaves the cursor where it is, as on an iPad: a real click would move it, and the box would be left. */
const tapOnly = (button: Locator) => button.evaluate((b: { click: () => void }) => b.click());

/** What the page threw meanwhile. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const PLAY = '#/character/Paladin';
const BUILD = '#/character/Wizard/build';

async function inventory(page: Page): Promise<void> {
  await go(page, PLAY);
  await page.getByRole('tab', { name: 'Inventory' }).click();
}
const gold = (page: Page) => page.locator('.coin.gp input');
const gearNames = (page: Page) => page.locator('li.item textarea.name');
/** Page code's view of the names in the gear list. */
const namesIn = (page: Page) =>
  gearNames(page).evaluateAll((boxes) => boxes.map((box) => (box as unknown as { value: string }).value));

test('coins and gear typed right before Back are kept, once', async ({ page }) => {
  const errors = pageErrors(page);
  await restore(page, { Paladin: 'paladin8-warlock2' });
  await inventory(page);
  await typeInto(page, gold(page), '77');
  await back(page);

  await inventory(page);
  await expect(gold(page)).toHaveValue('77');
  await typeInto(page, gearNames(page).first(), 'Potion of Courage');
  await back(page);

  await inventory(page);
  await expect(gearNames(page).first()).toHaveValue('Potion of Courage');
  await typeInto(page, page.getByPlaceholder('Add an item'), 'Rope');
  await back(page);

  await inventory(page);
  await expect(page.getByPlaceholder('Add an item')).toHaveValue('');
  expect((await namesIn(page)).filter((name) => name === 'Rope')).toEqual(['Rope']);
  const weight = page.getByRole('button', { name: /^Weight and place of Rope/ });
  await weight.click();
  await typeInto(page, page.getByRole('dialog', { name: 'Rope' }).getByRole('textbox').first(), '7,5');
  await back(page);

  await inventory(page);
  await expect(weight).toContainText('7.5');
  expect(errors).toEqual([]);
});

test('Escape in the weight window gives up what is typed there', async ({ page }) => {
  const errors = pageErrors(page);
  await restore(page, { Paladin: 'paladin8-warlock2' });
  await inventory(page);
  const open = page.locator('li.item button.weight').first();
  const before = await open.innerText();
  await open.click();
  await typeInto(page, page.locator('dialog[open]').getByRole('textbox').first(), '71');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(open).toHaveText(before);
  await back(page);
  await inventory(page);
  await expect(open).toHaveText(before);
  expect(errors).toEqual([]);
});

test("an attack's numbers and an action's name typed right before Back are kept, once", async ({ page }) => {
  const errors = pageErrors(page);
  await restore(page, { Paladin: 'paladin8-warlock2' });
  const combat = async () => {
    await go(page, PLAY);
    await page.getByRole('tab', { name: 'Combat' }).click();
  };
  await combat();
  await page.getByRole('button', { name: 'Edit attacks' }).click();
  const attack = page.locator('li.row').first();
  await expect(attack.getByLabel('To hit', { exact: true })).toHaveValue('+8');
  await typeInto(page, attack.getByLabel('To hit', { exact: true }), '+9');
  await back(page);

  await combat();
  // The typed number goes in as an extra on top of MPMB's own: applied twice it would be +10.
  await expect(page.locator('.attack').first()).toContainText('+9');
  await page.locator('.chip').first().click();
  const damage = page.locator('dialog[open] .bonuses input').nth(1);
  await expect(page.locator('dialog[open] .bonuses input').first()).toHaveValue('1');
  await typeInto(page, damage, '3');
  await back(page);

  await combat();
  await page.locator('.chip').first().click();
  await expect(damage).toHaveValue('3');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Edit actions' }).click();
  await page.locator('.kind button.own').first().click();
  // "+ Own" selects its stand-in name, so typing replaces it.
  await page.keyboard.type('Ring the bell');
  await back(page);

  await combat();
  await expect(page.getByText('Ring the bell')).toHaveCount(1);
  expect(errors).toEqual([]);
});

const rail = (page: Page) => page.getByRole('navigation', { name: 'Steps' });

test('a level, an ability score, a proficiency and a modifier typed right before Back are kept', async ({ page }) => {
  const errors = pageErrors(page);
  await restore(page, { Wizard: 'wizard10-evoker' });
  await go(page, BUILD);
  const step = async (name: RegExp) => {
    await go(page, BUILD);
    await rail(page).getByRole('button', { name }).click();
  };
  const level = page.locator('.lvl input').first();
  await expect(level).toHaveValue('10');
  await typeInto(page, level, '11');
  await back(page);

  await step(/Ability scores/);
  await expect(rail(page)).toContainText('Wizard 11');
  await page.getByRole('button', { name: 'Type in', exact: true }).click();
  const strength = page.getByLabel('Base Strength', { exact: true });
  await typeInto(page, strength, '17');
  await back(page);

  await step(/Ability scores/);
  await page.getByRole('button', { name: 'Type in', exact: true }).click();
  await expect(strength).toHaveValue('17');

  await step(/Skills/);
  const other = page.locator('input.other').first();
  await typeInto(page, other, 'Spiked armour');
  await back(page);

  await step(/Skills/);
  await expect(other).toHaveValue('Spiked armour');

  await step(/Modifiers/);
  const extra = page.locator('input.value:enabled').first();
  await typeInto(page, extra, '2');
  await back(page);

  await step(/Modifiers/);
  await expect(extra).toHaveValue('2');
  expect(errors).toEqual([]);
});

test('typed on one character, it stays off the other one opened next', async ({ page }) => {
  await restore(page, { Paladin: 'paladin8-warlock2', Other: 'paladin8-warlock2' });
  await inventory(page);
  await typeInto(page, gold(page), '77');
  // Straight to the other one, as the browser's Forward or a bookmark goes.
  // The one left is still drawn for a moment, on its Inventory tab; the one opened starts on another tab.
  const tab = page.getByRole('tab', { name: 'Inventory' });
  const opened = () => expect(tab).toHaveAttribute('aria-selected', 'false');
  await go(page, '#/character/Other');
  await opened();
  await tab.click();
  await expect(gold(page)).toHaveValue('25');
  await go(page, PLAY);
  await opened();
  await tab.click();
  await expect(gold(page)).toHaveValue('77');
});

test('a tap that leaves the cursor in the box: what is typed there applies first', async ({ page }) => {
  await restore(page, { Paladin: 'paladin8-warlock2', Wizard: 'wizard10-evoker' });
  await inventory(page);
  // MPMB's menu of a row can move it: the new name belongs to this item, not to the one in its row afterwards.
  await expect(gearNames(page)).toHaveCount(3);
  const [, second] = await namesIn(page);
  await typeInto(page, gearNames(page).first(), 'Potion of Courage');
  await tapOnly(page.locator('li.item button.more').first());
  await page.getByRole('menuitem', { name: /Move down/i }).click({ timeout: MENU });
  await expect.poll(() => namesIn(page)).toEqual([second, 'Potion of Courage', expect.any(String)]);

  // The other list's tab: the new item stays in the list it was typed under.
  const lists = page.locator('section[aria-labelledby="gear-title"] .line-tabs button');
  await typeInto(page, page.getByPlaceholder('Add an item'), 'Rope');
  await tapOnly(lists.nth(1));
  await expect(lists).toContainText([/4$/, /0$/]);
  await expect(gearNames(page)).toHaveCount(0);

  await page.getByRole('tab', { name: 'Combat' }).click();
  await page.getByRole('button', { name: 'Edit actions' }).click();
  await page.locator('.kind button.own').first().click();
  await page.keyboard.type('Ring the bell');
  await tapOnly(page.getByRole('button', { name: 'Remove New action' }));
  await expect(page.locator('.kind li.row input')).toHaveCount(0);
  await expect(page.locator('header.top .status')).toHaveText('Saved');
  await expect(page.locator('.kind li.row input')).toHaveCount(0);

  await go(page, BUILD);
  const level = page.locator('.lvl input').first();
  await typeInto(page, level, '12');
  await tapOnly(page.locator('.lvl button').last());
  await expect(level).toHaveValue('13');
});

test("the DM view's numbers typed right before Back are kept", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await encounterStored(page);
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByRole('button', { name: '+ Add terrain' }).click();
  const terrain = page.locator('section[aria-labelledby="enc-terrain"] li');
  await terrain.getByRole('combobox').selectOption({ index: 1 });
  const encounter = page.url();
  const count = page.locator('label.count input');
  const numbers = terrain.locator('label.number input');
  const typed: [Locator, string][] = [
    [count, '7'],
    [numbers.first(), '12'],
    [numbers.nth(1), '4'],
  ];
  for (const [box, text] of typed) {
    // Its page may have come by a link that left no other page of the app behind it.
    await page.evaluate(`history.replaceState(null, '', '#/dm'); history.pushState(null, '', '${encounter}')`);
    await typeInto(page, box, text);
    await page.goBack();
    await expect(box).toHaveCount(0);
    await page.goto(encounter);
    await expect(box).toHaveValue(text);
  }
  await page.reload();
  for (const [box, text] of typed) await expect(box).toHaveValue(text);

  // The cursor still in the round's box, "every round" takes that box away: the choice stays.
  await typeInto(page, numbers.nth(1), '9');
  const when = terrain.getByRole('combobox');
  await when.evaluate((select: { value: string; dispatchEvent: (event: unknown) => void }) => {
    select.value = 'every';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(when).toHaveValue('every');
  await expect(numbers).toHaveCount(1);
  expect(errors).toEqual([]);
});
