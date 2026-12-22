// NPCs and the loot pile, on the stand-in sync service: an NPC who fights (in the order) and one who
// is escorted (beside it), treasure found afterwards in the pile from the start, a drop when its monster falls, and
// "All to the Lager" landing in the group's Lager. Made-up names and items only.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative, hit points and gold the test types in */
import { expect, test } from '@playwright/test';
import { applyOps, EMPTY_LAGER } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { NO_GUIDE } from './no-guide.ts';
import { CODE, connect, routeSync } from './fake-service.ts';

test('NPCs fight along or are escorted, and the loot goes to the Lager', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  service.lager = applyOps(
    EMPTY_LAGER,
    [
      { op: 'addGroup', id: 'magic', name: 'Magic items', kind: 'place' },
      { op: 'addGroup', id: 'stuff', name: 'Materials', kind: 'count' },
    ],
    'Anna',
    Date.now(),
  );
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  await connect(page, 'Laptop');

  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();

  // Two NPCs from the monster list: a guard who fights, a commoner who is escorted.
  await page.getByRole('button', { name: '+ Add an NPC' }).click();
  let npcs = page.getByRole('dialog', { name: 'Add an NPC' });
  await npcs.getByLabel('Search').fill('guard');
  await npcs.getByRole('button', { name: 'Take Guard as an NPC' }).click();
  await page.getByRole('button', { name: '+ Add an NPC' }).click();
  npcs = page.getByRole('dialog', { name: 'Add an NPC' });
  await npcs.getByLabel('Search').fill('commoner');
  await npcs.getByRole('button', { name: 'Take Commoner as an NPC' }).click();
  const names = page.getByLabel('Name of the NPC');
  await names.nth(0).fill('Sergeant Harrow');
  await names.nth(0).press('Tab');
  await names.nth(1).fill('Old Pim');
  await names.nth(1).press('Tab');
  await page.getByLabel('Role of Old Pim').selectOption('escorted');

  // Treasure: a potion the goblin drops, and gold found afterwards.
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByLabel('What').nth(0).fill('Potion of Healing');
  await page.getByLabel('What').nth(0).press('Tab');
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByLabel('What').nth(1).fill('Gold');
  await page.getByLabel('What').nth(1).press('Tab');
  await page.getByLabel('Kind').nth(1).selectOption('coins');
  await page.getByLabel('How many').nth(1).fill('7');
  await page.getByLabel('How many').nth(1).press('Tab');
  await page.getByLabel('Where from').nth(1).selectOption('');

  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ana');
  await page.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Start the fight' }).click();
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await window.getByLabel('Initiative of Ana').fill('15');
  await window.getByLabel('Initiative of Sergeant Harrow').fill('10');
  await window.getByLabel('Initiative of Goblin Warrior').fill('12');
  await window.getByRole('button', { name: 'Begin round 1' }).click();

  // The guard is in the order, the commoner only with the party; the gold is in the pile from the start.
  await expect(page.locator('.order .name')).toHaveText(['Ana', 'Goblin Warrior', 'Sergeant Harrow']);
  const party = page.getByRole('region', { name: 'With the party' });
  await expect(party).toContainText('Fights with you');
  await expect(party).toContainText('Escorted · AC 10');
  await expect(party).toContainText('Old Pim');
  const loot = page.getByRole('region', { name: 'Loot pile' });
  await expect(loot.locator('li')).toHaveCount(1);
  await expect(loot).toContainText('7 Gold');

  // Looking at the escorted NPC, it takes damage like anyone.
  await party.getByRole('button', { name: 'Old Pim' }).click();
  await expect(page.locator('.main h2')).toHaveText('Old Pim');
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('1');
  await page.getByLabel('How much').press('Enter');
  await expect(page.locator('.main .now')).toContainText('3 of 4 hit points');

  // The goblin falls: its potion drops.
  await page.locator('.order .row').filter({ hasText: 'Goblin Warrior' }).click();
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('99');
  await page.getByLabel('How much').press('Enter');
  await expect(loot).toContainText('Potion of Healing');
  await expect(loot).toContainText('from Goblin Warrior');

  await loot.getByRole('button', { name: 'All to the Lager' }).click();
  await expect(loot.getByText('✓ In the Lager')).toHaveCount(2);
  expect(service.lager.copper).toBe(700);
  expect(service.lager.items.map((item) => [item.name, item.group, item.place])).toEqual([
    ['Potion of Healing', 'magic', 'Lager'],
  ]);
  await context.close();
});

test('a monster without hit points falls when the game master says so, and drops what it carries', async ({ page }) => {
  await page.goto('./#/dm/new');
  await page.getByLabel('Stat block').fill('Mill Shade\nMedium Undead, CR 1\nAC 12, Speed 9 m, Initiative +1');
  await page.getByRole('button', { name: 'Save monster' }).click();
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('mill shade');
  await picker.getByRole('button', { name: 'Add Mill Shade' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByLabel('What').fill('Silver key');
  await page.getByLabel('What').press('Tab');
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ysolde');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const start = page.getByRole('dialog', { name: 'Initiative' });
  await start.getByLabel('Initiative of Ysolde').fill('5');
  await start.getByLabel('Initiative of Mill Shade').fill('12');
  await start.getByRole('button', { name: 'Begin round 1' }).click();
  const loot = page.getByRole('region', { name: 'Loot pile' });
  await expect(loot).not.toContainText('Silver key');
  await page.getByRole('button', { name: 'Mark as slain' }).click();
  await expect(loot).toContainText('from Mill Shade');
  await expect(page.locator('.hp .now')).toContainText('Slain');
  await page.getByRole('button', { name: 'Not slain after all' }).click();
  await expect(page.getByRole('button', { name: 'Mark as slain' })).toBeVisible();
});
