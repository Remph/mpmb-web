// The party of a game master's campaign from the sync service (the stand-in, test/fake-sync.ts): its characters show up in
// an encounter without typing a name, stay there without a connection, and an older service changes nothing.
import { expect, test, type Page } from '@playwright/test';
import { FakeSync } from '../test/fake-sync.ts';
import { encounterStored } from './dm-prepare.ts';
import { CODE, connect, routeSync } from './fake-service.ts';

const BRAM = 2;
const CORA = 3;

/** Anna leads Ashfall; Bram's Wren and Cora's Pip play in it. */
function service(): FakeSync {
  const fake = new FakeSync();
  fake.addPlayer('Anna', CODE);
  fake.addPlayer('Bram', 'amber-quill-stone-fern');
  fake.addPlayer('Cora', 'lumen-harbor-twig-salt');
  fake.addCampaign('Ashfall', 'Anna', ['Bram', 'Cora']);
  plays(fake, BRAM, 'wren', 'Wren, the Bold');
  plays(fake, CORA, 'pip', 'Pip');
  return fake;
}

/** A character as that player's device synced it. */
function plays(fake: FakeSync, player: number, id: string, name: string): void {
  const mine = fake.characters.get(player) ?? new Map();
  mine.set(id, { id, version: 1, deleted: false, meta: { name }, data: '', updated: 0, device: 0, lease: null });
  fake.characters.set(player, mine);
}

const source = (page: Page) => page.getByLabel('Take them from');
const party = (page: Page) => page.getByRole('region', { name: 'Characters' });
const go = (page: Page, place: string) => page.getByRole('link', { name: place, exact: true }).click();

test('the characters of a campaign on Sync are in a new encounter without typing a name', async ({ page, context }) => {
  const fake = service();
  await routeSync(context, fake);
  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');

  await expect(source(page).getByRole('option')).toHaveText(['Only names I type', 'Sync: Ashfall']);
  await expect(party(page)).toContainText('No names typed in yet.');
  await expect(party(page)).toContainText('Pick your campaign above and the names come from Sync.');
  await source(page).selectOption('Sync: Ashfall');
  await expect(party(page).locator('li')).toHaveText([/Wren, the Bold\s*played by Bram/, /Pip\s*played by Cora/]);
  await expect(party(page)).toContainText("Sync hands over only a character's name and who plays it.");
  // A guest without Sync is typed in beside them.
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Tolan');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(party(page).locator('li b')).toHaveText(['Wren, the Bold', 'Pip', 'Tolan']);

  await go(page, 'Encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page.getByRole('switch', { checked: true })).toHaveText([
    /Wren, the Bold\s*Bram/,
    /Pip\s*Cora/,
    'Tolan',
  ]);
  await page.getByRole('switch', { name: /Wren/ }).click();
  await expect(page.getByRole('switch', { checked: true })).toHaveCount(2);

  // Someone joins on Sync: in the party the next time the game master looks, here after a reload.
  plays(fake, CORA, 'moss', 'Moss');
  await page.reload();
  await expect(page.getByRole('switch')).toHaveText([/Wren/, /Moss\s*Cora/, /Pip/, 'Tolan']);
  await expect(page.getByRole('switch', { name: /Wren/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /Moss/ })).toBeChecked();

  // Taken out of the party, a character is in no encounter, and can come back.
  await go(page, 'Session');
  await party(page).getByRole('button', { name: 'Remove Moss' }).click();
  await expect(party(page).locator('li', { hasText: 'Moss' })).toContainText('not in the party');
  await go(page, 'Encounters');
  await page.getByRole('link', { name: /New encounter/ }).click();
  await expect(page.getByRole('switch')).toHaveText([/Wren/, /Pip/, 'Tolan']);
  await go(page, 'Session');
  await party(page).getByRole('button', { name: 'Bring back Moss' }).click();
  await expect(party(page).locator('li', { hasText: 'Moss' })).toContainText('played by Cora');

  // Without a connection the names from the last time stay, and the page says so.
  fake.offline = true;
  await page.reload();
  await expect(party(page).locator('li b')).toHaveText(['Wren, the Bold', 'Moss', 'Pip', 'Tolan']);
  await expect(party(page).getByRole('status')).toHaveText(/Sync isn’t answering right now/);
  await expect(source(page).locator('option:checked')).toHaveText('Sync: Ashfall');

  // So they do with a service that names no characters (put back to an older version), and without the sync code.
  fake.offline = false;
  fake.namesCharacters = false;
  await page.reload();
  await expect(party(page).getByRole('status')).toHaveText(/Sync isn’t answering right now/);
  await page.evaluate(() => localStorage.removeItem('mpmb-web.sync'));
  await page.reload();
  await expect(party(page).getByRole('status')).toHaveText(/This device isn’t connected to Sync/);
  await expect(party(page).locator('li b')).toHaveText(['Wren, the Bold', 'Moss', 'Pip', 'Tolan']);

  // Back to typed names only.
  await source(page).selectOption('Only names I type');
  await expect(party(page).locator('li b')).toHaveText(['Tolan']);
});

test('who plays whom is filled in from Sync, and a hand-out names the characters', async ({ page, context }) => {
  await routeSync(context, service());
  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');
  await source(page).selectOption('Sync: Ashfall');
  await go(page, 'Encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await encounterStored(page);
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.keyboard.type('Bell Clapper');
  await page.getByLabel('Where from').selectOption('');
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const initiative = page.getByRole('dialog', { name: 'Initiative' });
  await initiative.getByLabel('Initiative of Wren, the Bold').fill('18');
  await initiative.getByLabel('Initiative of Pip').fill('3');
  await initiative.getByRole('button', { name: 'Begin round 1' }).click();
  await page.getByRole('button', { name: 'Who plays whom' }).click();
  const cast = page.getByRole('dialog', { name: /Who plays whom/ });
  await expect(cast.getByRole('combobox', { name: 'Wren, the Bold', exact: true })).toHaveValue('Bram');
  await expect(cast.getByRole('combobox', { name: 'Pip', exact: true })).toHaveValue('Cora');
  // The switch shows on for a campaign that never had it, but only Save makes it so.
  await expect(cast).toContainText('Not on yet: it only starts with Save.');
  await cast.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Who plays whom' }).click();
  await expect(cast.getByRole('switch')).toBeChecked();
  await expect(cast).not.toContainText('Not on yet');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Hand out' }).click();
  const handOut = page.getByRole('dialog', { name: /Hand out Bell Clapper/ });
  // The hand-out waits for the list of items, which a fresh browser reads for a while.
  await expect(handOut).toContainText('Only the name goes along', { timeout: 60_000 });
  await expect(handOut.getByRole('radio', { name: 'Wren, the Bold Bram gets it straight away' })).toBeVisible();
  await handOut.getByRole('radio', { name: 'Pip Cora gets it straight away' }).check();
  await handOut.getByRole('button', { name: 'Hand out', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Loot pile' })).toContainText('✓ Cora gets it');
});

test('a service that doesn’t name characters yet, or no sync code, offers typed names only', async ({
  page,
  context,
}) => {
  const fake = service();
  fake.namesCharacters = false;
  await routeSync(context, fake);
  await page.goto('./#/dm/session');
  await expect(party(page)).toContainText('No names typed in yet.');
  await expect(party(page)).toContainText('With a sync code (on the start page), the names of your group');
  await expect(source(page)).toHaveCount(0);

  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');
  await expect.poll(() => fake.log.filter((request) => request === 'GET /campaigns').length).toBeGreaterThan(0);
  await expect(party(page)).toContainText('No names typed in yet.');
  await expect(source(page)).toHaveCount(0);
  await expect(party(page)).toContainText("Nothing comes here from the players' sheets.");
});

test('who only plays in a campaign hears how names could come from Sync', async ({ page, context }) => {
  const fake = new FakeSync();
  fake.addPlayer('Anna', CODE);
  fake.addPlayer('Cora', 'lumen-harbor-twig-salt');
  fake.addCampaign('Coras Table', 'Cora', ['Anna']);
  await routeSync(context, fake);
  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');
  await expect(party(page)).toContainText('If you lead a campaign on Sync, the names come from there');
  await expect(source(page)).toHaveCount(0);
});

test('a typed name taken out hands the focus to the row after it, past a character who is out', async ({
  page,
  context,
}) => {
  await routeSync(context, service());
  await connect(page, 'Laptop');
  await page.goto('./#/dm/session');
  await source(page).selectOption('Sync: Ashfall');
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Tolan, Isa, Quill');
  await page.getByRole('button', { name: 'Done' }).click();
  // Its row stays, with another button: it counts when the rows are counted.
  await party(page).getByRole('button', { name: 'Remove Pip' }).click();
  await expect(party(page).getByRole('button', { name: 'Bring back Pip' })).toBeFocused();
  await party(page).getByRole('button', { name: 'Remove Tolan' }).click();
  await expect(party(page).getByRole('button', { name: 'Remove Isa' })).toBeFocused();
});
