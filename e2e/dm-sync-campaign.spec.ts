// A game master who is in several campaigns on Sync: the loot, the hand-outs and "Your turn" of a fight go to the
// campaign it is fought in, on the stand-in sync service. A campaign here that takes its characters from Sync says
// which that is; for another one the first loot asks, once. Made-up names only.
/* eslint-disable ts-patterns/no-magic-numbers -- the gold and initiative the test types in */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { applyOps, EMPTY_LAGER } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { encounterStored } from './dm-prepare.ts';
import { CODE, connect, routeSync } from './fake-service.ts';
import { READING } from './hand-out-table.ts';

const LAGER = applyOps(
  EMPTY_LAGER,
  [
    { op: 'addGroup', id: 'magic', name: 'Magic items', kind: 'place' },
    { op: 'addGroup', id: 'stuff', name: 'Materials', kind: 'count' },
  ],
  'Anna',
  0,
);

const go = (page: Page, place: string) =>
  page
    .getByRole('navigation', { name: "The game master's places" })
    .getByRole('link', { name: place, exact: true })
    .click();
const pile = (page: Page) => page.getByRole('region', { name: 'Loot pile' });
const goldOf = (service: FakeSync) =>
  Object.fromEntries(service.campaigns.map((campaign) => [campaign.name, campaign.lager.copper / 100]));

/** Campaigns by name, each with who runs it and who plays in it, and one character each for Bram and Cora. */
function table(...campaigns: [name: string, gm: string, players: string[]][]): FakeSync {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  service.addPlayer('Bram', 'amber-quill-stone-fern');
  service.addPlayer('Cora', 'lumen-harbor-twig-salt');
  campaigns.forEach(([name, gm, players]) => service.addCampaign(name, gm, players));
  service.campaigns.forEach((campaign) => (campaign.lager = LAGER));
  return service;
}

function plays(service: FakeSync, player: number, name: string, campaign: number): void {
  const mine = service.characters.get(player) ?? new Map();
  const meta = { name, campaign };
  mine.set(name, { id: name, version: 1, deleted: false, meta, data: '', updated: 0, device: 0, lease: null });
  service.characters.set(player, mine);
}

async function open(page: Page, context: BrowserContext, service: FakeSync): Promise<void> {
  await routeSync(context, service);
  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');
  await expect(page.getByLabel('Take them from')).toBeVisible();
}

/** An encounter with a goblin and treasure found afterwards (gold as "50 gold"), up to its first round. */
async function fight(page: Page, first: string, ...treasure: string[]): Promise<void> {
  await go(page, 'Encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  // The encounter before it is still drawn for a moment, with the same buttons: only the new one is empty.
  await expect(page.getByText('Add a monster first.')).toBeVisible();
  await encounterStored(page);
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await treasure.reduce<Promise<void>>(async (before, what, at) => {
    await before;
    await page.getByRole('button', { name: '+ Add treasure' }).click();
    // An amount of coins: "50 gold" matches, "Silver key" doesn't. Try it: https://regex101.com/?regex=%5E%28%5Cd%2B%29%20gold%24&testString=50%20gold
    const gold = /^(\d+) gold$/.exec(what)?.[1];
    const row = page.locator('.treasure > li').nth(at);
    if (gold) await row.getByLabel('Kind').selectOption('coins');
    const box = row.getByLabel(gold ? 'How much' : 'What');
    await box.fill(gold ?? what);
    await box.press('Tab');
    await row.getByLabel('Where from').selectOption('');
  }, Promise.resolve());
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const initiative = page.getByRole('dialog', { name: 'Initiative' });
  await initiative.getByLabel(`Initiative of ${first}`).fill('30');
  await initiative.getByRole('button', { name: 'Begin round 1' }).click();
  await expect(page.locator('.order .name').first()).toHaveText(first);
}

async function endFight(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'End the fight' }).click();
  await page.getByRole('button', { name: 'End it' }).click();
  await expect(page.getByRole('button', { name: 'End the fight' })).toHaveCount(0);
}

test('loot goes to the campaign the fight belongs to, not to the first one the game master plays in', async ({
  page,
  context,
}) => {
  const service = table(['Coras Table', 'Cora', ['Anna']], ['Ashfall', 'Anna', ['Bram']]);
  plays(service, 2, 'Wren', 2);
  await open(page, context, service);
  await page.getByLabel('Take them from').selectOption('Sync: Ashfall');
  await fight(page, 'Wren', '50 gold', 'Silver key');

  await expect(pile(page)).toContainText('Goes to Ashfall’s Lager.');
  // Its characters say which campaign it is: nothing to change.
  await expect(pile(page).getByRole('button', { name: 'Change' })).toHaveCount(0);
  await pile(page).getByRole('button', { name: 'To the Lager', exact: true }).first().click();
  await expect(pile(page).locator('.sent')).toHaveText('✓ In Ashfall’s Lager');
  expect(goldOf(service)).toEqual({ 'Coras Table': 0, Ashfall: 50 });

  // The end of the fight names what nobody has yet.
  await page.getByRole('button', { name: 'End the fight' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Still in the loot pile: Silver key. It all stays with the encounter.',
  );
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await pile(page).getByRole('button', { name: 'To the Lager', exact: true }).click();
  await expect(pile(page).locator('.sent')).toHaveCount(2);
  await page.getByRole('button', { name: 'End the fight' }).click();
  await expect(page.getByRole('alert')).toContainText('End the fight?');
  await expect(page.getByRole('alert')).not.toContainText('Still in the loot pile');
});

test('Your turn goes to the players of the campaign that is being played, each with its own switch', async ({
  page,
  context,
}) => {
  const service = table(['Ashfall', 'Anna', ['Bram']], ['Moonwell', 'Anna', ['Cora']]);
  plays(service, 2, 'Wren', 1);
  plays(service, 3, 'Pip', 2);
  await open(page, context, service);
  await page.getByLabel('Take them from').selectOption('Sync: Ashfall');
  await fight(page, 'Wren');
  const party = page.getByRole('complementary');
  await party.getByRole('button', { name: 'Who plays whom' }).click();
  await expect(page.getByRole('dialog')).toContainText('For Ashfall: this campaign’s characters come from there.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(party).toContainText('Your turn goes to the devices in Ashfall.');
  await expect.poll(() => service.turns.turns.map((turn) => [turn.campaign, turn.nowName])).toEqual([[1, 'Wren']]);
  await endFight(page);
  await expect.poll(() => service.turns.turns).toEqual([]);

  // Another evening, the other campaign.
  await go(page, 'Session');
  await page.getByRole('button', { name: '+ Campaign' }).click();
  await expect(page.getByLabel('Take them from')).toHaveValue('');
  await page.getByLabel('Take them from').selectOption('Sync: Moonwell');
  await fight(page, 'Pip');
  await expect(party).toContainText('Your turn goes to the devices in Moonwell.');
  await expect.poll(() => service.turns.turns.map((turn) => [turn.campaign, turn.nowName])).toEqual([[2, 'Pip']]);

  // Off for this one: the other campaign keeps its own.
  await party.getByRole('button', { name: 'Who plays whom' }).click();
  await page.getByRole('dialog').getByRole('switch', { name: 'Show it on players’ devices' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(party).toContainText('Players don’t see on their devices whose turn it is.');
  await expect.poll(() => service.turns.turns).toEqual([]);
  expect(await page.evaluate(`JSON.parse(localStorage.getItem('mpmb-web.dm')).turns.by`)).toEqual({
    '1': true,
    '2': false,
  });
});

const turnsOf = (service: FakeSync) => service.turns.turns.map((turn) => `${turn.campaign} ${turn.nowName}`);

/** Two campaigns on Sync; Ashfall's fight runs with "Your turn" on, and Wren has the turn. */
async function ashfallRuns(page: Page, context: BrowserContext): Promise<FakeSync> {
  const service = table(['Ashfall', 'Anna', ['Bram']], ['Moonwell', 'Anna', ['Cora']]);
  plays(service, 2, 'Wren', 1);
  plays(service, 3, 'Pip', 2);
  await open(page, context, service);
  await page.getByLabel('Take them from').selectOption('Sync: Ashfall');
  await fight(page, 'Wren');
  await page.getByRole('button', { name: 'Who plays whom' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => turnsOf(service)).toEqual(['1 Wren']);
  return service;
}

async function anotherCampaign(page: Page): Promise<void> {
  await go(page, 'Session');
  await page.getByRole('button', { name: '+ Campaign' }).click();
  await expect(page.getByLabel('Take them from')).toHaveValue('');
}

test('Your turn goes from the players whose fight another campaign’s fight takes the place of', async ({
  page,
  context,
}) => {
  const service = await ashfallRuns(page, context);
  await anotherCampaign(page);
  // Opened again on another page: which campaign the turns went to is kept with the fight.
  await page.reload();
  await page.getByLabel('Take them from').selectOption('Sync: Moonwell');
  await fight(page, 'Pip');
  await expect.poll(() => turnsOf(service)).toEqual(['2 Pip']);
  await endFight(page);
  await expect.poll(() => turnsOf(service)).toEqual([]);
});

test('Your turn goes from the players when the campaign of the running fight is deleted', async ({ page, context }) => {
  const service = await ashfallRuns(page, context);
  // Two others stay: with a single one left, that one is the fight's.
  await anotherCampaign(page);
  await page.getByRole('button', { name: '+ Campaign' }).click();
  const campaigns = page.getByLabel('Campaign', { exact: true });
  await expect(campaigns.getByRole('option')).toHaveCount(3);
  await campaigns.selectOption({ index: 0 });
  await expect(page.getByLabel('Take them from')).toHaveValue(/.+/);
  await page.getByRole('button', { name: 'Delete campaign' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  // Without a visit to the fight.
  await expect.poll(() => turnsOf(service)).toEqual([]);
});

test('Your turn moves along when the fight’s campaign takes its characters from another one', async ({
  page,
  context,
}) => {
  const service = await ashfallRuns(page, context);
  await go(page, 'Session');
  await page.getByLabel('Take them from').selectOption('Sync: Moonwell');
  await expect.poll(() => turnsOf(service)).toEqual([]);
  await go(page, 'Fight');
  await expect.poll(() => turnsOf(service)).toEqual(['2 Wren']);
  await endFight(page);
  await expect.poll(() => turnsOf(service)).toEqual([]);
});

test('a campaign with typed names is asked for once, with the first loot, and can be changed', async ({
  page,
  context,
}) => {
  const service = table(['Coras Table', 'Cora', ['Anna']], ['Ashfall', 'Anna', ['Bram']], ['Moonwell', 'Anna', []]);
  await open(page, context, service);
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Fenn');
  await page.getByRole('button', { name: 'Done' }).click();
  await fight(page, 'Fenn', '50 gold', '7 gold', 'Bell Clapper');
  await expect(pile(page)).not.toContainText('Goes to');

  await pile(page).getByRole('button', { name: 'To the Lager', exact: true }).first().click();
  const window = page.getByRole('dialog', { name: 'Which campaign is this?' });
  // Nothing is picked for them, the campaigns they lead come first, and nothing went out yet.
  await expect(window.getByRole('radio')).toHaveCount(3);
  await expect(window.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(window.locator('b')).toHaveText(['Ashfall', 'Moonwell', 'Coras Table']);
  await expect(window.getByRole('button', { name: 'To the Lager', exact: true })).toBeDisabled();
  await window.getByRole('radio', { name: /Ashfall/ }).check();
  await window.getByRole('button', { name: 'To the Lager', exact: true }).click();
  await expect(pile(page).locator('.sent')).toHaveText('✓ In Ashfall’s Lager');
  expect(goldOf(service)).toEqual({ 'Coras Table': 0, Ashfall: 50, Moonwell: 0 });

  // The hand-out and "Your turn" know it from now on, also after a reload.
  await page.reload();
  await expect(pile(page)).toContainText('Goes to Ashfall’s Lager.');
  await page.getByRole('button', { name: 'Who plays whom' }).click();
  await expect(page.getByRole('radio', { name: /Ashfall/ })).toBeChecked();
  await page.keyboard.press('Escape');

  // It was the wrong one.
  await pile(page).getByRole('button', { name: 'Change' }).click();
  await expect(window.getByRole('radio', { name: /Ashfall/ })).toBeChecked();
  await window.getByRole('radio', { name: /Moonwell/ }).check();
  await window.getByRole('button', { name: 'Save' }).click();
  await expect(pile(page)).toContainText('Goes to Moonwell’s Lager.');
  await pile(page).getByRole('button', { name: 'All to the Lager' }).click();
  await expect(pile(page).locator('.sent')).toHaveText([
    '✓ In Ashfall’s Lager',
    '✓ In Moonwell’s Lager',
    '✓ In Moonwell’s Lager',
  ]);
  expect(goldOf(service)).toEqual({ 'Coras Table': 0, Ashfall: 50, Moonwell: 7 });
});

test('a hand-out starts at the fight’s campaign, or asks for it', async ({ page, context }) => {
  const service = table(['Ashfall', 'Anna', ['Bram']], ['Moonwell', 'Anna', ['Cora']]);
  plays(service, 3, 'Pip', 2);
  await open(page, context, service);
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Fenn');
  await page.getByRole('button', { name: 'Done' }).click();
  await fight(page, 'Fenn', 'Bell Clapper');
  await pile(page).getByRole('button', { name: 'Hand out' }).click();
  const window = page.getByRole('dialog');
  // The window grows when the list of items is there; a click just then would miss.
  await expect(window).toContainText('Only the name goes along', { timeout: READING });
  await expect(window.getByRole('radio')).toHaveCount(2);
  await expect(window.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(window.getByRole('button', { name: 'Hand out', exact: true })).toHaveCount(0);
  await window.getByRole('radio', { name: /Moonwell/ }).check();
  await expect(window.getByRole('radio', { name: /Cora/ })).toBeVisible();
  await window.getByRole('button', { name: 'Hand out', exact: true }).click();
  await expect(pile(page)).toContainText('Handed out');
  expect(service.offers.offers.map((offer) => offer.campaign)).toEqual([2]);
  // The answer counts for the loot too.
  await page.getByRole('button', { name: 'End the fight' }).click();
  await expect(page.getByRole('alert')).not.toContainText('Still in the loot pile');
  await page.getByRole('button', { name: 'End it' }).click();
  await fight(page, 'Fenn', '9 gold');
  await expect(pile(page)).toContainText('Goes to Moonwell’s Lager.');
});

test('the only campaign on Sync is named before the loot goes there', async ({ page, context }) => {
  // Anna only plays in it: what she prepares here isn't on Sync.
  const service = table(['Coras Table', 'Cora', ['Anna']]);
  await routeSync(context, service);
  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Fenn');
  await page.getByRole('button', { name: 'Done' }).click();
  await fight(page, 'Fenn', '50 gold');
  await expect(pile(page)).toContainText('Goes to Coras Table’s Lager.');
  await expect(pile(page).getByRole('button', { name: 'Change' })).toHaveCount(0);
});
