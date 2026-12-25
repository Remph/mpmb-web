// The table of the hand-out tests: the sync service with a campaign, a signed-in device for each player and a fight with
// something in its loot pile. Made-up names only.
import { expect, type Browser, type Page } from '@playwright/test';
import { FakeSync } from '../test/fake-sync.ts';
import { encounterStored } from './dm-prepare.ts';
import { routeSync } from './fake-service.ts';
import { NO_GUIDE } from './no-guide.ts';

export const CODES = { Mara: 'cedar-falcon-moss-tide', Bram: 'amber-quill-stone-fern', Cora: 'lumen-harbor-twig-salt' };

/** Starting the engine for the list of items takes a while in a fresh browser on a slow machine. */
export const READING = 60_000;

/** Mara leads Ashfall, Bram and Cora play in it. */
export function table(): FakeSync {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  return service;
}

/** A device of one player, signed in with their code on the start page. */
export async function device(
  browser: Browser,
  service: FakeSync,
  name: keyof typeof CODES,
  hasTouch = false,
): Promise<Page> {
  const context = await browser.newContext({ hasTouch, storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  await page.goto('./');
  await page.getByRole('button', { name: 'Type your code' }).click();
  const window = page.getByRole('dialog', { name: 'Sync with your code' });
  await window.getByRole('textbox', { name: 'Your code' }).fill(CODES[name].replaceAll('-', ' '));
  await window.getByRole('textbox', { name: 'This device’s name, shown to your other devices' }).fill('Laptop');
  await window.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText(`Connected as ${name}: your characters are syncing.`)).toBeVisible();
  return page;
}

/** A new encounter with a goblin: a fight needs a monster to start. */
export async function encounterWithGoblin(page: Page): Promise<void> {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await encounterStored(page);
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
}

/** The game master's fight against a goblin, with one magic item found afterwards in the loot pile from the start. */
export async function fightWithLoot(page: Page, item: string): Promise<void> {
  await encounterWithGoblin(page);
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByLabel('What').fill(item);
  await page.getByLabel('What').press('Tab');
  await page.getByLabel('Kind').selectOption('magic');
  await startFight(page);
}

/** Starts the fight of an encounter with a goblin and one treasure row, which is found afterwards. */
export async function startFight(page: Page): Promise<void> {
  await page.getByLabel('Where from').selectOption('');
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ysolde');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await window.getByLabel('Initiative of Ysolde').fill('15');
  await window.getByLabel('Initiative of Goblin Warrior').fill('12');
  await window.getByRole('button', { name: 'Begin round 1' }).click();
}
