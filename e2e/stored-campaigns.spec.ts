// Campaigns exactly as the app stored them, one sample per format (test/stored-campaigns/README.md), opened in the
// browser: once as the browser's own storage with a fight in progress, once as a campaign file on a new device. Every
// page of the game master's area shows them, and the fight goes on. Made-up names only.
import { expect, test, type Page } from '@playwright/test';
import { recordsIn, samples, type StoredBrowser } from '../test/stored-campaigns/stored.ts';
import { beginAnyway } from './dm-prepare.ts';

interface StoredEncounter {
  name: string;
  treasure?: { kind: string }[];
  left?: { name: string }[];
}

interface StoredFight {
  order: { hp: number | null; maxHp: number | null; temp?: number }[];
}

const go = (page: Page, place: string) => page.locator('.top').getByRole('link', { name: place, exact: true }).click();
const openName = (page: Page) => page.getByLabel('Campaign', { exact: true }).locator('option:checked');

/** Puts a sample into the browser before the area first opens its databases. A string: this file has no page types. */
const restore = (page: Page, stored: string) =>
  page.evaluate(`(async (stored) => {
    Object.entries(stored.localStorage).forEach(([key, value]) => localStorage.setItem(key, value));
    await Promise.all(stored.databases.map(({ name, version, stores }) => new Promise((resolve, reject) => {
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => {
        for (const { name, keyPath, records } of stores) {
          const kept = request.result.createObjectStore(name, { keyPath });
          records.forEach((record) => kept.put(record));
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => { request.result.close(); resolve(); };
    })));
  })(${stored})`);

/** Something thrown while a page is drawn leaves it half empty; the tests then say what it was. */
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** The campaign's page, its sessions, encounters and the own monsters. */
async function walk(page: Page): Promise<void> {
  await go(page, 'Session');
  const sessions = page.getByRole('list', { name: 'Sessions' }).getByRole('link');
  await expect(openName(page)).toHaveText('The Drowned Bell');
  await expect(sessions).toHaveText([/^About the campaign/, 'Session 2: The tower', /^Session 1: Three rings/]);
  // Not someone's first evening.
  await expect(page.getByText('Your first evening as game master')).toHaveCount(0);
  await sessions.first().click();
  const party = page.getByRole('region', { name: 'Characters' });
  await expect(party.locator('li b')).toHaveText(['Wren, the Bold', 'Moss', 'Pip', 'Tolan']);
  await expect(party.locator('li', { hasText: 'Moss' })).toContainText('not in the party');
  await expect(party.locator('li', { hasText: 'Wren' })).toContainText('played by Bram');
  const parts = page.getByRole('navigation', { name: 'Parts' }).getByRole('link');
  await parts.getByText('People').click();
  await expect(page.locator('.notes b')).toHaveText('Mayor Holt');

  await sessions.last().click();
  await expect(page.locator('.title')).toContainText('Played 9 January 2024');
  await parts.getByText('The ferry').click();
  await expect(page.locator('blockquote')).toHaveText(['Fog lies on the water.', /Ilsa\s*"Two silver each\."/]);
  await expect(page.getByRole('link', { name: 'Bandits at the landing' })).toBeVisible();

  await go(page, 'Encounters');
  await page.getByRole('link', { name: /^The drowned chapel/ }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('The drowned chapel');
  await expect(page.locator('.stepper b')).toHaveText(['1', '2']);
  await expect(page.getByRole('switch', { checked: true })).toHaveText([/^Wren, the Bold/, /^Pip/]);
  await expect(page.locator('.npcs li')).toHaveCount(2);
  await expect(page.getByLabel('Name of the NPC').first()).toHaveValue('Sergeant Harrow');
  await expect(page.getByLabel('Role of Old Pim')).toHaveValue('escorted');
  await expect(page.locator('.npcs img')).toHaveCount(1);
  const treasure = page.locator('.treasure > li');
  await expect(treasure).toHaveCount(5);
  await expect(treasure.nth(2).getByLabel('What')).toHaveValue('Potion of Healing');
  await expect(treasure.nth(2).getByLabel('How many')).toHaveValue('2');
  await expect(treasure.nth(2).getByLabel('Where from').locator('option:checked')).toHaveText(
    'Goblin Warrior drops it',
  );
  const terrain = page.getByRole('region', { name: 'Terrain' }).getByRole('listitem');
  await expect(terrain).toHaveCount(3);
  await expect(terrain.nth(1).getByRole('textbox', { name: 'Round' })).toHaveValue('2');
  await expect(page.getByLabel('Notes')).toHaveValue('The water is knee-deep.\nThe rope is rotten.');

  await go(page, 'Monsters');
  // In the list: the encounter still drawn for a moment names the same monster, as a link too.
  await page
    .locator('.list')
    .getByRole('link', { name: /^The Bellkeeper/ })
    .click();
  const block = page.locator('.block');
  await expect(block.getByRole('heading', { name: 'The Bellkeeper' })).toBeVisible();
  await expect(block.locator('.face img')).toHaveCount(1);
  await expect(block).toContainText('Every creature in the tower hears its own name.');
  await expect(page.locator('.phases button')).toHaveText([
    'Phase 1',
    'Phase 2: The Bell Cracks',
    'Phase 3: Low Tide',
    'Phase 4',
  ]);
  await page.getByRole('button', { name: 'Phase 2: The Bell Cracks' }).click();
  await expect(block.locator('.tile.ac')).toContainText('13');
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await expect(page.getByLabel('Stat block', { exact: true })).toHaveValue(/^The Bellkeeper\nLarge Undead/);
  await page.getByRole('link', { name: 'Cancel' }).click();
  await page.getByRole('link', { name: /^Mill Shade/ }).click();
  await expect(block.getByRole('heading', { name: 'Mill Shade' })).toBeVisible();
}

samples('browser').forEach(({ file, text }) => {
  test(`a browser that stored ${file} opens it, with its fight going on`, async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto('./');
    await restore(page, text);

    await page.goto('./#/dm/fight');
    const order = page.locator('.order .row');
    await expect(page.locator('.round b')).toHaveText('2');
    await expect(order.locator('.name')).toHaveText([
      'Wren, the Bold',
      'The Bell Wraith',
      'Goblin Warrior 1',
      'Goblin Warrior 2',
      'Sergeant Harrow',
      'Pip',
    ]);
    await expect(order.nth(0)).toContainText('Poisoned · 2 rounds left');
    await expect(order.nth(1)).toContainText('Concentrating');
    await expect(order.nth(2)).toContainText('Slain');
    await expect(order.locator('.hp b')).toHaveText(['80', '0', '6', '11']);
    // Temporary ones and another maximum: only the newer fights have some.
    const [stored] = recordsIn(JSON.parse(text) as StoredBrowser, 'mpmb-web-dm', 'fights') as unknown as StoredFight[];
    await expect(order.locator('.numbers')).toHaveText(
      stored!.order.flatMap(({ hp, maxHp, temp }) => (hp === null ? [] : [`${temp ? `+${temp} ` : ''}${hp}/${maxHp}`])),
    );
    await expect(page.locator('.reminders').getByRole('heading')).toHaveText(['Rising water', 'The bell tolls']);
    // "All" and the damage dice were on.
    await expect(page.locator('.blocks h2')).toContainText(['Goblin Warrior 2', 'The Bell Wraith']);
    await expect(page.getByRole('switch', { name: 'Damage dice' })).toBeChecked();
    await expect(page.getByRole('region', { name: 'With the party' })).toContainText('Old Pim');
    const loot = page.getByRole('region', { name: 'Loot pile' }).getByRole('listitem');
    await expect(loot).toHaveText([/Lantern of Low Tide/, /70 Gold/, /Potion of Healing/, /River pearl/]);
    await expect(loot.nth(0)).toContainText('✓ Handed out');
    // An older fight didn't keep whose Lager it was.
    // "✓ In the Lager" and "✓ In Ashfall’s Lager" match, "To the Lager" doesn't. Try it: https://regex101.com/?regex=%E2%9C%93+In+%28the%7CAshfall%E2%80%99s%29+Lager&testString=%E2%9C%93+In+the+Lager
    await expect(loot.nth(2)).toContainText(/✓ In (the|Ashfall’s) Lager/);

    await order.nth(1).click();
    const main = page.locator('.main');
    await expect(main.locator('.phase')).toContainText('Phase 2: The Bell Cracks since round 1');
    const used = main.getByRole('group').locator('[aria-pressed="true"]');
    await expect(used).toHaveCount(3);

    // It goes on, and back past the stored turns.
    await page.getByRole('button', { name: 'Next turn: Sergeant Harrow' }).click();
    await expect(order.nth(4)).toHaveAttribute('aria-current', 'step');
    // The bell tolled already, also where the order was changed since and it lies between the two.
    await expect(page.locator('.reminders').getByRole('heading')).toHaveText(['Rising water', 'The bell tolls']);
    const back = page.getByRole('button', { name: 'Back', exact: true });
    await back.click();
    await back.click();
    await expect(order.nth(1)).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('.reminders').getByRole('heading')).toHaveText(['Rising water']);
    await page.reload();
    await expect(order.nth(1)).toHaveAttribute('aria-current', 'step');

    await walk(page);
    await go(page, 'Session');
    await page.getByLabel('Campaign', { exact: true }).selectOption('The Night Mail');
    await expect(page.getByRole('radio', { name: /^Nobody/ })).toBeChecked();
    await go(page, 'Encounters');
    await page.getByRole('link', { name: /^The mail coach/ }).click();
    await expect(page.getByRole('switch', { checked: true })).toHaveText(['Fenn']);
    // Loot its fight left there, and its coins as they were, also with a name of their own: only the newer ones have them.
    const encounters = recordsIn(JSON.parse(text) as StoredBrowser, 'mpmb-web-dm', 'encounters');
    const { left = [], treasure = [] } = (encounters as unknown as StoredEncounter[]).find(
      ({ name }) => name === 'The mail coach',
    )!;
    await expect(page.getByRole('region', { name: 'Loot pile' }).getByRole('listitem').locator('b')).toHaveText(
      left.map(({ name }) => name),
    );
    const coins = page.locator('.treasure > li').getByLabel('How much');
    await expect(coins).toHaveCount(treasure.filter(({ kind }) => kind === 'coins').length);
    if (treasure.length) await expect(coins).toHaveValue('4');
    expect(errors).toEqual([]);
  });
});

samples('campaign-file').forEach(({ file, text }) => {
  test(`a new device loads ${file} and starts its fight`, async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto('./#/dm/session');
    await expect(openName(page)).toHaveText('My campaign');
    await page
      .locator('input[type=file][accept*=json]')
      .first()
      .setInputFiles({ name: file, mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.getByRole('status').filter({ hasText: 'Loaded' })).toHaveText(
      'Loaded: the campaign "The Drowned Bell", 2 monsters, 2 encounters, 2 sessions.',
    );
    await walk(page);

    await go(page, 'Encounters');
    await page.getByRole('link', { name: /^The drowned chapel/ }).click();
    await page.getByRole('button', { name: 'Start the fight' }).click();
    await beginAnyway(page);
    await expect(page.locator('.order .row')).toHaveCount(6);
    await expect(page.getByRole('region', { name: 'Loot pile' }).getByRole('listitem')).toHaveCount(2);
    expect(errors).toEqual([]);
  });
});
