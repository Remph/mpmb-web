// Makes the two samples of what the game master's area stores (test/stored-campaigns/README.md): it uses the built app
// in Firefox like a game master would, fills in every field there is, and writes down what the app stored. The samples
// are named after their format's version, and one that is there is never written over: tests open the old ones for good,
// so that a change can't break the campaigns people have.
//
// For a new format: give it something to fill in below, then run it. A field that is new without a new version: the same,
// and raise REVISION first.
// Usage: node tools/make-dm-samples.ts
import fs from 'node:fs';
import path from 'node:path';
import { firefox, type Locator, type Page } from '@playwright/test';
import { build, preview } from 'vite';
import { CODE, connect, routeSync } from '../e2e/fake-service.ts';
import { applyOps, EMPTY_LAGER } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import type { StoredBrowser } from '../test/stored-campaigns/stored.ts';

const OUT = 'test/stored-campaigns';
const PORT = 4186;
/** Counts the samples of one version of the browser's database (browser-4.json, browser-4.1.json); 0 for a new one. */
const REVISION = 7;

const KEEPER = [
  'The Bellkeeper',
  'Large Undead (Drowned), CR 6',
  'AC 15, HP 136 (16d10+48), Speed 9 m, swim 12 m, Initiative +5',
  'STR 19 DEX 12 CON 17 INT 10 WIS 14 CHA 15',
  'Saving Throws Con +6, Wis +5',
  'Resistances Cold',
  'Immunities Poison; Poisoned, Exhaustion',
  'Vulnerabilities Thunder',
  'Senses darkvision 18 m',
  'Languages the ones it knew in life',
  '',
  'Traits',
  'Legendary Resistance (2/Day). It chooses to succeed.',
  '',
  'Actions',
  'Anchor Chain. +7 to hit, reach 4.5 m. Hit: 13 (2d8+4) bludgeoning damage.',
  'Black Water (Recharge 5–6). DC 15 Constitution save, 18 (4d8) cold damage and Restrained.',
  '',
  'Bonus Actions',
  'Undertow. It moves up to its swim speed.',
  '',
  'Reactions',
  'Toll. When it is hit, one creature it can see is Deafened.',
  '',
  'Legendary Actions (3)',
  'Drag. One creature it grapples moves 3 m.',
  '',
  'Lair Actions',
  'Rising Tide. The water rises by 30 cm.',
  '',
  'Bronze Echoes',
  'Echo (1/Day). Every creature in the tower hears its own name.',
].join('\n');

const SHADE = 'Mill Shade\nMedium Undead, CR 1\nAC 12, Speed 9 m';

const SCRIPT = `var iFileName = "Drowned gear.js";
RequiredSheetVersion("24.0.0");
SourceList["DG"] = { name : "Drowned gear", abbreviation : "DG", group : "Samples" };
MagicItemsList["lantern of low tide"] = {
  name : "Lantern of Low Tide",
  source : ["DG", 0],
  type : "Wondrous Item",
  rarity : "rare",
  description : "Its light shows what the water hides.",
  descriptionFull : ["Its light shows what the water hides."]
};`;

/** Anna leads Ashfall, where three characters are on Sync; its Lager has a place for loot. And Moonwell, still empty. */
function service(): FakeSync {
  const fake = new FakeSync();
  fake.addPlayer('Anna', CODE);
  fake.addPlayer('Bram', 'amber-quill-stone-fern');
  fake.addPlayer('Cora', 'lumen-harbor-twig-salt');
  fake.addCampaign('Ashfall', 'Anna', ['Bram', 'Cora']);
  fake.addCampaign('Moonwell', 'Anna', []);
  const plays = (player: number, id: string, name: string) => {
    const mine = fake.characters.get(player) ?? new Map();
    mine.set(id, { id, version: 1, deleted: false, meta: { name }, data: '', updated: 0, device: 0, lease: null });
    fake.characters.set(player, mine);
  };
  const [bram, cora] = [2, 3];
  plays(bram, 'wren', 'Wren, the Bold');
  plays(cora, 'pip', 'Pip');
  plays(cora, 'moss', 'Moss');
  fake.campaigns[0]!.lager = applyOps(
    EMPTY_LAGER,
    [
      { op: 'addGroup', id: 'magic', name: 'Magic items', kind: 'place' },
      { op: 'addGroup', id: 'stuff', name: 'Materials', kind: 'count' },
    ],
    'Anna',
    Date.now(),
  );
  return fake;
}

const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: typeof name === 'string' });
const press = (scope: Page | Locator, name: string | RegExp) => button(scope, name).click();
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });
/** Fills a text box and leaves it, which saves it. */
async function type(box: Locator, text: string): Promise<void> {
  await box.fill(text);
  await box.press('Tab');
}

async function names(page: Page, typed: string): Promise<void> {
  await press(page, '+ Type a name');
  await page.getByLabel('Names, separated by commas').fill(typed);
  await press(page, 'Done');
}

async function addMonster(page: Page, name: string): Promise<void> {
  await press(page, '+ Add monsters');
  const window = dialog(page, 'Add monsters');
  await window.getByLabel('Search').fill(name);
  await press(window, `Add ${name}`);
  await press(window, 'Done');
}

async function addNpc(page: Page, monster: string, name: string): Promise<void> {
  await press(page, '+ Add an NPC');
  const window = dialog(page, 'Add an NPC');
  await window.getByLabel('Search').fill(monster);
  await press(window, `Take ${monster} as an NPC`);
  await type(page.getByLabel('Name of the NPC').last(), name);
}

interface Treasure {
  name: string;
  kind: 'magic' | 'material' | 'coins';
  count: number;
  /** As its box says it. */
  from: string;
}

async function addTreasure(page: Page, { name, kind, count, from }: Treasure): Promise<void> {
  await press(page, '+ Add treasure');
  const row = page.locator('.treasure > li').last();
  if (kind !== 'coins') await type(row.getByLabel('What'), name);
  await row.getByLabel('Kind').selectOption(kind);
  await type(row.getByLabel(kind === 'coins' ? 'How much' : 'How many'), String(count));
  await row.getByLabel('Where from').selectOption(from);
}

interface TerrainRow {
  name: string;
  at: number;
  when: 'every' | 'from' | 'once';
  round?: number;
  text: string;
}

async function addTerrain(page: Page, { name, at, when, round, text }: TerrainRow): Promise<void> {
  await press(page, '+ Add terrain');
  const row = page.getByRole('region', { name: 'Terrain' }).getByRole('listitem').last();
  await type(row.getByLabel('What', { exact: true }), name);
  await type(row.getByLabel('Initiative'), String(at));
  await row.getByLabel('When').selectOption(when);
  if (round) await type(row.getByRole('textbox', { name: 'Round' }), String(round));
  await type(row.getByLabel('What happens'), text);
}

/** Gives a picture through its button: a small photo from the device, or an icon by its name. */
async function picture(page: Page, opens: string, icon?: { search: string; name: string }): Promise<void> {
  await press(page, opens);
  const window = dialog(page, /^Picture for/);
  if (icon) {
    await window.getByLabel('Or pick an icon').fill(icon.search);
    await press(window, icon.name);
  } else {
    const drawn = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const SIDE = 64;
      canvas.width = canvas.height = SIDE;
      const context = canvas.getContext('2d')!;
      context.fillStyle = 'teal';
      context.fillRect(0, 0, SIDE, SIDE);
      return canvas.toDataURL('image/png').split(',')[1]!;
    });
    await window
      .locator('input[type=file]')
      .setInputFiles({ name: 'teal.png', mimeType: 'image/png', buffer: Buffer.from(drawn, 'base64') });
    await window.locator('img').waitFor();
  }
  await press(window, 'Use this one');
  await window.waitFor({ state: 'hidden' });
}

/** The own monsters: a boss with every box and a phase of each kind, and one that gives almost nothing. */
async function monsters(page: Page): Promise<void> {
  await page.goto('./#/dm/new');
  await page.getByLabel('Stat block', { exact: true }).fill(KEEPER);
  const phase = async (name: string, hp: string, number?: string) => {
    await press(page, '+ Add a phase');
    await page.getByLabel('Name of the phase').fill(name);
    await page.getByLabel('Hit points when it starts').selectOption(hp);
    if (number) await page.getByLabel('Starts with').fill(number);
  };
  await phase('The Bell Cracks', 'A number of my own …', '80');
  await page
    .getByLabel('Stat block', { exact: true })
    .fill(KEEPER.replace('The Bellkeeper', 'The Bell Wraith').replace('AC 15', 'AC 13'));
  await phase('Low Tide', 'Stay as they are');
  await phase('', 'Full, as in its block');
  await press(page, 'Save monster');
  await page.waitForURL(/monsters\/own/);
  await picture(page, 'Change picture');

  await page.goto('./#/dm/new');
  await page.getByLabel('Stat block', { exact: true }).fill(SHADE);
  await press(page, 'Save monster');
  await page.waitForURL(/monsters\/own/);

  await page.goto('./#/dm/monsters/srd%3Agoblin-warrior');
  await page.getByRole('heading', { name: 'Goblin Warrior' }).waitFor();
  await picture(page, 'Change picture', { search: 'wolf', name: 'Wolf' });
  await press(page, 'Imperial');
}

const tab = (page: Page, name: string) => page.locator('.top').getByRole('link', { name, exact: true }).click();

/** A campaign with its party from Sync, and one with typed names whose encounters start empty. */
async function campaigns(page: Page): Promise<void> {
  await page.goto('./#/dm/session');
  await type(page.getByLabel('Name', { exact: true }), 'The Drowned Bell');
  await page.getByLabel('Take them from').selectOption('Sync: Ashfall');
  await press(page, 'Remove Moss');
  await names(page, 'Tolan');
  await press(page, '+ Add a part');
  await page.getByLabel('Title of the part').fill('People');
  await page.getByLabel('Notes', { exact: true }).fill('#Mayor Holt# lies badly.');
  await press(page, 'Done');

  await press(page, '+ Session');
  await page.getByLabel('Title', { exact: true }).fill('Session 1: Three rings');
  await page.getByLabel('Date').fill('2024-01-09');
  await press(page, 'Done');
  await press(page, '+ Add a part');
  await page.getByLabel('Title of the part').fill('The ferry');
  await page
    .getByLabel('Notes', { exact: true })
    .fill('#Goal:# cross the lake.\n> Fog lies on the water.\n> Ilsa: "Two silver each."');
  await press(page, 'Done');
  await press(page, '+ Encounter here');
  await type(page.getByLabel('Name', { exact: true }), 'Bandits at the landing');
  await addMonster(page, 'Bandit');

  await tab(page, 'Session');
  await press(page, '+ Session');
  await page.getByLabel('Title', { exact: true }).fill('Session 2: The tower');
  await press(page, 'Done');

  await page.goto('./#/dm/session');
  await press(page, '+ Campaign');
  await type(page.getByLabel('Name', { exact: true }), 'The Night Mail');
  await names(page, 'Ysolde Marr, Fenn');
  await page.getByRole('radio', { name: /^Nobody/ }).check();
  await tab(page, 'Encounters');
  await press(page, '+ New');
  await type(page.getByLabel('Name', { exact: true }), 'The mail coach');
  await page.getByRole('switch', { name: 'Fenn' }).click();
  await addMonster(page, 'Mill Shade');

  // Its names are typed, so its first loot asks which campaign on Sync it is.
  await addTreasure(page, { name: 'Fare', kind: 'coins', count: 4, from: 'Found afterwards' });
  // Nobody gets this one: it stays with the encounter after the fight.
  await addTreasure(page, { name: 'Sealed letter', kind: 'magic', count: 1, from: 'Found afterwards' });
  await picture(page, 'Change picture: Sealed letter', { search: 'diamond', name: 'Diamond' });
  await press(page, 'Start the fight');
  await dialog(page, 'Initiative').getByLabel('Initiative of Fenn').fill('9');
  await press(dialog(page, 'Initiative'), 'Begin round 1');
  await page.waitForURL(/#\/dm\/fight$/);
  const loot = page.getByRole('region', { name: 'Loot pile' });
  await press(loot.getByRole('listitem').filter({ hasText: 'Gold' }), 'To the Lager');
  const which = dialog(page, 'Which campaign is this?');
  await which.getByRole('radio', { name: /Moonwell/ }).check();
  await press(which, 'To the Lager');
  await page.getByText('✓ In Moonwell’s Lager').waitFor();
  await press(page, 'End the fight');
  await press(page, 'End it');

  await tab(page, 'Session');
  await page.getByLabel('Campaign', { exact: true }).selectOption('The Drowned Bell');
}

/** The encounter with everything in it. */
async function chapel(page: Page): Promise<void> {
  await tab(page, 'Encounters');
  await press(page, '+ New');
  await page.getByText('No monsters in this encounter yet.').waitFor();
  await type(page.getByLabel('Name', { exact: true }), 'The drowned chapel');
  await addMonster(page, 'The Bellkeeper');
  await addMonster(page, 'Goblin Warrior');
  await press(page, 'One more: Goblin Warrior');
  await page.getByRole('switch', { name: 'Tolan' }).click();

  await addNpc(page, 'Guard', 'Sergeant Harrow');
  await addNpc(page, 'Commoner', 'Old Pim');
  await page.getByLabel('Role of Old Pim').selectOption('escorted');
  await picture(page, 'Change picture: Sergeant Harrow', { search: 'raven', name: 'Raven' });
  await picture(page, 'Change picture: Old Pim');

  await press(page, 'Add-on scripts');
  const scripts = dialog(page, 'Add-on scripts');
  await scripts
    .locator('input[type=file]')
    .setInputFiles({ name: 'drowned.js', mimeType: 'text/javascript', buffer: Buffer.from(SCRIPT) });
  await scripts.getByText('1 magic item found: Lantern of Low Tide').waitFor();
  await press(scripts, 'Close');
  const found = 'Found afterwards';
  const goblin = 'Goblin Warrior drops it';
  await addTreasure(page, { name: 'Lantern of Low Tide', kind: 'magic', count: 1, from: found });
  await addTreasure(page, { name: 'Gold', kind: 'coins', count: 70, from: found });
  await addTreasure(page, { name: 'Potion of Healing', kind: 'magic', count: 2, from: goblin });
  await addTreasure(page, { name: 'River pearl', kind: 'material', count: 3, from: goblin });
  await addTreasure(page, { name: 'Bronze Clapper', kind: 'magic', count: 1, from: 'The Bellkeeper drops it' });
  await picture(page, 'Change picture: Lantern of Low Tide');
  await picture(page, 'Change picture: Bronze Clapper', { search: 'diamond', name: 'Diamond' });

  await addTerrain(page, { name: 'Rising water', at: 20, when: 'every', text: 'DC 13 Strength save or Prone.' });
  await addTerrain(page, { name: 'Falling stones', at: 5, when: 'from', round: 2, text: '10 (3d6) damage.' });
  await addTerrain(page, { name: 'The bell tolls', at: 15, when: 'once', round: 2, text: 'Everyone is Deafened.' });
  await type(page.getByLabel('Notes'), 'The water is knee-deep.\nThe rope is rotten.');
}

const next = (page: Page, name: string) => press(page, `Next turn: ${name}`);
const look = (page: Page, name: string) => page.locator('.order .row').filter({ hasText: name }).click();
const dot = (page: Page, name: string) =>
  page
    .locator('.main')
    .getByRole('group', { name: new RegExp(`^${name}:`) })
    .getByRole('button')
    .first()
    .click();

/** Damage, healing or temporary hit points for the one whose block shows; `max`: with the switch for the maximum. */
async function hitPoints(page: Page, opens: string, amount: number, max?: string): Promise<void> {
  await press(page, opens);
  await page.getByLabel('How much').fill(String(amount));
  if (max) await page.getByRole('switch', { name: max }).click();
  await press(page, 'Apply');
}
const harm = (page: Page, amount: number) => hitPoints(page, '− Damage', amount);

/** Another initiative for someone, by a tap on the one in the order. */
async function number(page: Page, name: string, initiative: number): Promise<void> {
  await press(page, new RegExp(`^Change the initiative of ${name},`));
  const box = page.getByLabel(`Initiative of ${name}`, { exact: true });
  await box.fill(String(initiative));
  await box.press('Enter');
}

async function condition(page: Page, name: string, rounds = ''): Promise<void> {
  await press(page, '+ Condition');
  await page.locator('.main').getByRole('combobox').selectOption(name);
  await page.getByLabel('Rounds, this one counted').fill(rounds);
  await press(page, 'Put on');
}

/** Round 2 of its fight: someone down, conditions, uses, a phase, reminders, and loot on each of its ways. */
async function fight(page: Page): Promise<void> {
  await press(page, 'Start the fight');
  const window = dialog(page, 'Initiative');
  await window.getByRole('switch', { name: 'Roll each monster on its own' }).click();
  const initiative = {
    'Wren, the Bold': 21,
    'The Bellkeeper': 18,
    'Goblin Warrior 1': 12,
    'Goblin Warrior 2': 11,
    'Sergeant Harrow': 10,
    Pip: 7,
  };
  for (const [name, value] of Object.entries(initiative))
    await window.getByLabel(`Initiative of ${name}`, { exact: true }).fill(String(value));
  await press(window, 'Begin round 1');
  await page.waitForURL(/#\/dm\/fight$/);
  await press(page, 'Who plays whom');
  const cast = dialog(page, /Who plays whom/);
  await cast.getByRole('combobox', { name: 'Wren, the Bold' }).selectOption('Bram');
  await cast.getByRole('combobox', { name: 'Pip' }).selectOption('Nobody');
  await press(cast, 'Save');

  await next(page, 'The Bellkeeper');
  await dot(page, 'Legendary Resistance');
  await dot(page, 'Black Water');
  await condition(page, 'concentrating');
  await harm(page, 100);
  await hitPoints(page, '+ Heal', 20, 'Raises max HP too');
  await press(page, 'Start phase 2: The Bell Cracks');
  await press(page, 'Done: Rising water');
  await look(page, 'Pip');
  await condition(page, 'frightened', '1');
  await look(page, 'Wren');
  await condition(page, 'poisoned', '3');
  await next(page, 'Goblin Warrior 1');
  await harm(page, 99);
  await look(page, 'The Bell Wraith');
  await dot(page, 'Legendary actions');
  await hitPoints(page, 'Temp HP', 12);
  for (const name of [
    'Goblin Warrior 2',
    'Sergeant Harrow',
    'Pip',
    'Wren, the Bold',
    'The Bell Wraith',
    'Goblin Warrior 2',
  ])
    await next(page, name);
  await hitPoints(page, '− Damage', 4, 'Lowers max HP too');
  // Both goblins now act before the bell, which tolled already: it doesn't toll again this round.
  await number(page, 'Goblin Warrior 1', 17);
  await number(page, 'Goblin Warrior 2', 16);
  await look(page, 'The Bell Wraith');
  await dot(page, 'Legendary actions');
  await page.getByRole('region', { name: 'With the party' }).getByRole('button', { name: 'Old Pim' }).click();
  await harm(page, 1);

  const loot = page.getByRole('region', { name: 'Loot pile' });
  await press(loot.getByRole('listitem').filter({ hasText: 'Potion of Healing' }), 'To the Lager');
  await loot.getByText('✓ In Ashfall’s Lager').waitFor();
  await press(loot.getByRole('listitem').filter({ hasText: 'Lantern of Low Tide' }), 'Hand out');
  const handOut = dialog(page, /Hand out Lantern of Low Tide/);
  await handOut.getByText('Its light shows what the water hides.').waitFor();
  await press(handOut, 'Hand out');
  await loot.getByText('Handed out · 0 of').waitFor();
  await page.getByRole('switch', { name: 'Damage dice' }).click();
  await press(page, 'All');
  await rollHp(page);
}

/** Hit points rolled from the next fight on: this one keeps the numbers that the tests know. */
async function rollHp(page: Page): Promise<void> {
  await tab(page, 'Encounters');
  await press(page, 'Start over');
  await press(page.getByRole('alert'), 'Start over');
  const window = dialog(page, 'Initiative');
  await window.getByRole('switch', { name: 'Roll hit points' }).click();
  await press(window, 'Close');
}

/** Everything the area keeps in the browser: its databases, found by their name, and its entries in localStorage. */
const stored = (page: Page): Promise<StoredBrowser> =>
  page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const databases = (await indexedDB.databases())
      .flatMap(({ name }) => (name?.startsWith('mpmb-web-dm') ? [name] : []))
      .sort();
    const read = async (name: string) => {
      const db = await done(indexedDB.open(name));
      const stores = await Promise.all(
        [...db.objectStoreNames].map(async (store) => {
          const kept = db.transaction(store).objectStore(store);
          return {
            name: store,
            keyPath: kept.keyPath as string,
            records: (await done(kept.getAll())) as { id: string }[],
          };
        }),
      );
      const { version } = db;
      db.close();
      return { name, version, stores };
    };
    return {
      databases: await Promise.all(databases.map(read)),
      localStorage: Object.fromEntries(
        Object.entries(localStorage)
          .filter(([key]) => key.startsWith('mpmb-web.dm'))
          .sort(([a], [b]) => a.localeCompare(b)),
      ) as Record<string, string>,
    };
  });

/** Writes a sample, unless its format has one. */
function keep(name: string, version: number, text: string, revision = 0): void {
  const file = path.join(OUT, `${name}-${version}${revision ? `.${revision}` : ''}.json`);
  if (fs.existsSync(file)) console.log(`${file} is there already and stays as it is.`);
  else {
    fs.writeFileSync(file, text);
    console.log(`Wrote ${file}.`);
  }
}

// The stand-in service answers at this address (e2e/fake-service.ts).
process.env['VITE_SYNC_URL'] = 'https://sync.remph.de';
await build({ logLevel: 'error' });
const server = await preview({ preview: { port: PORT, strictPort: true } });
const browser = await firefox.launch();
try {
  const context = await browser.newContext({
    baseURL: `http://localhost:${PORT}/`,
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  await routeSync(context, service());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await connect(page, 'Laptop');
  await monsters(page);
  await campaigns(page);
  await chapel(page);
  await fight(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    tab(page, 'Session').then(() => press(page, 'Save the campaign')),
  ]);
  const file = fs.readFileSync(await download.path(), 'utf8');
  const kept = await stored(page);
  const main = kept.databases.find(({ name }) => name === 'mpmb-web-dm')!;
  keep('campaign-file', (JSON.parse(file) as { version: number }).version, file);
  keep('browser', main.version, `${JSON.stringify(kept, null, 1)}\n`, REVISION);
} finally {
  await browser.close();
  await server.close();
}
