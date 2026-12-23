// Hand-outs in real browsers on the stand-in sync service (test/fake-sync.ts): the game master hands a magic item
// from the loot pile to the table, the players answer Want on their own devices, a roll-off decides, the loser hears
// who got it; an item given to one player goes into their character's sheet and the Lager lists it with them.
// Made-up names only.
/* eslint-disable ts-patterns/no-magic-numbers -- rolls the test sets */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { FakeSync } from '../test/fake-sync.ts';
import type { Offer } from '../src/offers/protocol.ts';
import { routeSync } from './fake-service.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
const CODES = { Mara: 'cedar-falcon-moss-tide', Bram: 'amber-quill-stone-fern', Cora: 'lumen-harbor-twig-salt' };

/** Mara leads Ashfall, Bram and Cora play in it. */
function table(): FakeSync {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  return service;
}

/** A device of one player, signed in with their code on the start page. */
async function device(browser: Browser, service: FakeSync, name: keyof typeof CODES): Promise<Page> {
  const context = await browser.newContext({ storageState: NO_GUIDE });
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

/** Moves the page's clock two minutes on: the time after which a window closed with something owed comes back. */
async function twoMinutesLater(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ahead = Date.now() + 2 * 60 * 1000 - performance.now();
    Date.now = () => ahead + performance.now();
  });
}

/** Waits until the page has read the hand-outs twice more, so what a read brings back is on screen. */
async function twoReads(page: Page): Promise<void> {
  const read = () => page.waitForResponse((answer) => new URL(answer.url()).pathname === '/news');
  await read();
  await read();
}

/** The game master's fight against a goblin, with one magic item found afterwards in the loot pile from the start. */
async function fightWithLoot(page: Page, item: string): Promise<void> {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  // A fight needs a monster to start.
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByLabel('What').fill(item);
  await page.getByLabel('What').press('Tab');
  await page.getByLabel('Kind').selectOption('magic');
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

test('the table answers Want, a roll-off decides, the loser hears who got it', async ({ browser }) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  const bram = await device(browser, service, 'Bram');
  const cora = await device(browser, service, 'Cora');

  await fightWithLoot(mara, 'Cloak of Protection');
  const loot = mara.getByRole('region', { name: 'Loot pile' });
  await loot.getByRole('button', { name: 'Hand out' }).click();
  const handOut = mara.getByRole('dialog', { name: 'Loot pile Hand out Cloak of Protection' });
  await expect(handOut.getByRole('radio', { name: 'Everyone at the table' })).toBeChecked();
  await expect(handOut.getByRole('radio', { name: 'Bram' })).toBeVisible();
  await handOut.getByRole('button', { name: 'Hand out', exact: true }).click();
  await expect(handOut).toBeHidden();
  await expect(loot).toContainText('Handed out · 0 of 2 answered');

  // Each player's device asks, over whatever is on screen.
  const ask = (page: Page) => page.getByRole('dialog', { name: 'Mara hands out Cloak of Protection' });
  // The game master sends only the name; with no character open here, there is nothing to read it in.
  await expect(ask(bram)).toContainText('Open one of your characters, and this window shows what the item does.');
  await ask(bram).getByRole('button', { name: 'Want' }).click();
  await expect(ask(bram)).toBeHidden();
  await expect(loot).toContainText('Handed out · 1 of 2 answered');
  await ask(cora).getByRole('button', { name: 'Want' }).click();

  // Both want it: the game master's window opens by itself.
  const answers = mara.getByRole('dialog', { name: 'Handed out · answers Cloak of Protection' });
  await expect(answers).toContainText('2 want it.');
  await expect(answers.getByRole('button', { name: 'Give to Bram' })).toBeVisible();
  service.offers.rolls.push(12, 12, 7, 18);
  await answers.getByRole('button', { name: 'Roll off' }).click();
  await expect(answers).toContainText('They are rolling off');

  const roll = (page: Page) => page.getByRole('dialog', { name: 'Mara hands out Roll off for Cloak of Protection' });
  await roll(bram).getByRole('button', { name: 'Roll a d20' }).click();
  await expect(roll(bram).getByRole('button', { name: 'Rolled' })).toBeDisabled();
  // A die for each of the two: Bram's own first with its number, Cora's still waiting.
  await expect(roll(bram).locator('.die')).toHaveText(['12', '']);
  await roll(cora).getByRole('button', { name: 'Roll a d20' }).click();
  // A tie: both roll again.
  await expect(roll(bram)).toContainText('A tie: roll again (round 2)');
  await roll(bram).getByRole('button', { name: 'Roll a d20' }).click();
  await roll(cora).getByRole('button', { name: 'Roll a d20' }).click();

  await expect(cora.getByRole('dialog', { name: 'Mara hands out Cloak of Protection is yours' })).toContainText(
    'You have no character on this device yet.',
  );
  const decided = bram.getByRole('dialog', { name: 'Cloak of Protection Hand-out decided' });
  await expect(decided).toContainText('Cora gets Cloak of Protection.');
  await expect(decided.locator('.die')).toHaveText(['7', '18']);
  await expect(decided.locator('.die.won')).toHaveText('18');
  await decided.getByText('Close', { exact: true }).click();
  await expect(decided).toBeHidden();
  await expect(loot).toContainText('✓ Cora gets it');
  await answers.getByText('Close', { exact: true }).click();
  await expect(answers).toBeHidden();
  expect(service.offers.offers[0]).toMatchObject({ state: 'won', winner: 'Cora', round: 1 });
});

test('an item given to one player goes into their character, and the Lager lists it there', async ({ browser }) => {
  const service = table();
  const bram = await device(browser, service, 'Bram');
  const changesAlert = bram.getByRole('dialog', { name: 'MPMB says What changed' });
  await bram.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await bram.getByRole('button', { name: 'New character' }).click();
  await bram
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const name = bram.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('Wren');
  await name.press('Tab');
  await bram.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  // Back on the list, so putting it in opens the character again.
  await bram.goto('./#/');

  const mara = await device(browser, service, 'Mara');
  await fightWithLoot(mara, 'Cloak of Protection');
  const loot = mara.getByRole('region', { name: 'Loot pile' });
  await loot.getByRole('button', { name: 'Hand out' }).click();
  const handOut = mara.getByRole('dialog', { name: 'Loot pile Hand out Cloak of Protection' });
  await handOut.getByRole('radio', { name: 'Bram' }).check();
  await handOut.getByRole('button', { name: 'Hand out', exact: true }).click();
  await expect(loot).toContainText('✓ Bram gets it');

  const won = bram.getByRole('dialog', { name: 'Mara hands out Cloak of Protection is yours' });
  await expect(won.getByRole('radio', { name: 'Wren' })).toBeChecked();
  // Later closes it; nothing else changes.
  // It came up by itself, so a key pressed while typing elsewhere must not press one of its buttons.
  await expect(won).toBeFocused();
  await won.getByRole('button', { name: 'Later' }).click();
  await expect(won).toBeHidden();
  expect(service.offers.offers[0]?.state).toBe('won');
  // Nobody has it yet, so the window comes back by itself after two minutes, without a reload.
  await twoMinutesLater(bram);
  await won.getByRole('button', { name: 'Put it in Wren' }).click({ timeout: STARTUP });
  await expect(won).toBeHidden({ timeout: STARTUP });
  await expect(bram).toHaveURL((url) => url.hash.startsWith('#/character/'));
  await bram.getByRole('tab', { name: 'Inventory' }).click();
  const magicCard = bram.locator('section.panel').filter({ has: bram.locator('#magic-title') });
  await expect(magicCard).toContainText('Cloak of Protection');
  expect(service.offers.offers[0]?.state).toBe('taken');
  expect(service.lagerOf(1).items.map((item) => [item.name, item.place])).toEqual([['Cloak of Protection', 'Wren']]);
  await expect(loot).toContainText('✓ Bram has it');
});

test('an offer that comes up while a player types is not answered by the keys', async ({ browser }) => {
  const service = table();
  const bram = await device(browser, service, 'Bram');
  await bram.getByRole('button', { name: 'New character' }).click();
  await bram
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await bram.getByRole('textbox', { name: 'Name', exact: true }).click({ timeout: STARTUP });
  const { body } = service.handle('POST', 'https://sync.remph.de/login', {}, { code: CODES.Mara, device: 'Laptop' });
  const mara = { authorization: `Bearer ${(body as { token: string }).token}` };
  service.handle('POST', 'https://sync.remph.de/offers', mara, { campaign: 1, name: 'Wand of Web' });
  await bram.keyboard.type('Wren of the long and winding road ', { delay: 60 });
  const ask = bram.getByRole('dialog', { name: 'Mara hands out Wand of Web' });
  await expect(ask).toBeVisible();
  expect(service.offers.offers[0]?.replies[0]?.answer).toBeNull();
  // What it does comes from MPMB's list in the character open here.
  const rules = ask.getByRole('region', { name: 'What it does' });
  await expect(rules).toContainText('This wand has 7 charges.', { timeout: STARTUP });
  await expect(ask).toContainText('Requires Attunement by a Spellcaster');
  await ask.getByRole('button', { name: 'Want' }).click();
  await expect(ask).toBeHidden();

  // An item the character's sources don't know: the player asks the game master.
  service.handle('POST', 'https://sync.remph.de/offers', mara, { campaign: 1, name: 'Glimmerstone of Odd Luck' });
  const odd = bram.getByRole('dialog', { name: 'Mara hands out Glimmerstone of Odd Luck' });
  await expect(odd).toContainText("Your character's sources don't list this item. Ask Mara what it does.");
  await expect(odd.getByRole('region', { name: 'What it does' })).toHaveCount(0);
  await odd.getByRole('button', { name: 'Pass' }).click();
  await expect(odd).toBeHidden();

  // On the start page the window asks for a character. It covers the page, so the player closes it to open one, and
  // it comes back with the text; closed after that, the next character opening doesn't bring it back.
  await bram.goto('./#/');
  await expect(bram.getByRole('button', { name: 'New character' })).toBeVisible();
  service.handle('POST', 'https://sync.remph.de/offers', mara, { campaign: 1, name: 'Cloak of Protection' });
  const cloak = bram.getByRole('dialog', { name: 'Mara hands out Cloak of Protection' });
  await expect(cloak).toContainText('Open one of your characters');
  await cloak.getByRole('button', { name: 'Close' }).click();
  await expect(cloak).toBeHidden();
  await bram.locator('.characters a.card').first().click();
  await expect(cloak.getByRole('region', { name: 'What it does' })).toContainText('+1 bonus', { timeout: STARTUP });
  await expect(cloak).toContainText('needs attunement');
  await cloak.getByRole('button', { name: 'Close' }).click();
  await expect(cloak).toBeHidden();
});

test('a window that comes back waits for the one on screen, and not at all once the player rolled', async ({
  browser,
}) => {
  const service = table();
  const as = (name: keyof typeof CODES) => {
    const { body } = service.handle('POST', 'https://sync.remph.de/login', {}, { code: CODES[name], device: 'Phone' });
    return { authorization: `Bearer ${(body as { token: string }).token}` };
  };
  const [mara, cora] = [as('Mara'), as('Cora')];
  const send = (who: { authorization: string }, path: string, body: unknown) =>
    expect(service.handle('POST', `https://sync.remph.de/offers${path}`, who, body).status).toBeLessThan(300);
  const bram = await device(browser, service, 'Bram');
  const ask = (item: string) => bram.getByRole('dialog', { name: `Mara hands out ${item}` });

  send(mara, '', { campaign: 1, name: 'Wand of Web' });
  await ask('Wand of Web').getByRole('button', { name: 'Close' }).click();
  send(mara, '', { campaign: 1, name: 'Cloak of Protection' });
  await expect(ask('Cloak of Protection')).toBeVisible();
  // The wand's time is up while the cloak's window is open: swapped in now, it would take the tap meant for the cloak.
  await twoMinutesLater(bram);
  await twoReads(bram);
  await expect(ask('Wand of Web')).toBeHidden();
  await ask('Cloak of Protection').getByRole('button', { name: 'Want' }).click();
  await ask('Wand of Web').getByRole('button', { name: 'Pass' }).click();
  await expect(ask('Wand of Web')).toBeHidden();
  const answerOf = (offer: number) => service.offers.offers[offer]?.replies.find((reply) => reply.player === 'Bram');
  expect([answerOf(0)?.answer, answerOf(1)?.answer]).toEqual(['pass', 'want']);

  // A roll-off: once Bram rolled, only the others are waited for, so his closed window stays closed.
  send(cora, '/2/answer', { want: true });
  send(mara, '/2/decide', { roll: true });
  const roll = ask('Roll off for Cloak of Protection');
  await roll.getByRole('button', { name: 'Close' }).click();
  await twoMinutesLater(bram);
  await roll.getByRole('button', { name: 'Roll a d20' }).click();
  await expect(roll.getByRole('button', { name: 'Rolled' })).toBeDisabled();
  await roll.getByRole('button', { name: 'Close' }).click();
  await expect(roll).toBeHidden();
  await twoMinutesLater(bram);
  await twoReads(bram);
  await expect(roll).toBeHidden();
});

test('a hand-out taken back leaves the loot row free, also after the service forgot it', async ({ browser }) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  await fightWithLoot(mara, 'Cloak of Protection');
  const loot = mara.getByRole('region', { name: 'Loot pile' });
  await loot.getByRole('button', { name: 'Hand out' }).click();
  await mara
    .getByRole('dialog', { name: 'Loot pile Hand out Cloak of Protection' })
    .getByRole('button', { name: 'Hand out', exact: true })
    .click();
  await loot.getByRole('button', { name: 'Answers' }).click();
  const answers = mara.getByRole('dialog', { name: 'Handed out · answers Cloak of Protection' });
  await answers.getByRole('button', { name: 'Take back' }).click();
  await answers.getByText('Close', { exact: true }).click();
  await expect(loot.getByRole('button', { name: 'Hand out' })).toBeVisible();
  service.now += 2 * 3_600_000;
  await mara.reload();
  await expect(loot.getByRole('button', { name: 'To the Lager', exact: true })).toBeVisible();
  await expect(loot).not.toContainText('Handed out');
});

test('a winner who has the item already says so, and the game master can still end a won hand-out', async ({
  browser,
}) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  const bram = await device(browser, service, 'Bram');
  await fightWithLoot(mara, 'Wand of Web');
  const loot = mara.getByRole('region', { name: 'Loot pile' });
  const give = async () => {
    await loot.getByRole('button', { name: 'Hand out' }).click();
    const handOut = mara.getByRole('dialog', { name: 'Loot pile Hand out Wand of Web' });
    await handOut.getByRole('radio', { name: 'Bram' }).check();
    await handOut.getByRole('button', { name: 'Hand out', exact: true }).click();
    await expect(loot).toContainText('✓ Bram gets it');
  };
  const won = bram.getByRole('dialog', { name: 'Mara hands out Wand of Web is yours' });
  const answers = mara.getByRole('dialog', { name: 'Handed out · answers Wand of Web' });

  // Taken back, Bram's window goes and the item is free to hand out again.
  await give();
  await expect(won).toBeVisible();
  await loot.getByRole('button', { name: 'Answers' }).click();
  await answers.getByRole('button', { name: 'Take back' }).click();
  await expect(answers).toContainText('Taken back');
  await expect(answers.getByRole('button', { name: 'Take back' })).toBeHidden();
  await answers.getByText('Close', { exact: true }).click();
  await expect(won).toBeHidden();

  // Without a character on this device, the Lager lists it with the player.
  await give();
  await won.getByRole('button', { name: 'I have it already' }).click();
  await expect(won).toBeHidden();
  await expect(loot).toContainText('✓ Bram has it');
  expect(service.lagerOf(1).items.map((item) => [item.name, item.place])).toEqual([['Wand of Web', 'Bram']]);

  // With one, it is listed with the character, whose sheet stays as it is.
  await bram.getByRole('button', { name: 'New character' }).click();
  await bram
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const name = bram.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('Wren');
  await name.press('Tab');
  await bram.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  const { body } = service.handle('POST', 'https://sync.remph.de/login', {}, { code: CODES.Mara, device: 'Phone' });
  const asMara = { authorization: `Bearer ${(body as { token: string }).token}` };
  service.handle('POST', 'https://sync.remph.de/offers', asMara, { campaign: 1, name: 'Bag of Holding', to: 'Bram' });
  const bag = bram.getByRole('dialog', { name: 'Mara hands out Bag of Holding is yours' });
  // The window grows when the item's text comes; a click just then would miss.
  await expect(bag.getByRole('region', { name: 'What it does' })).toBeVisible({ timeout: STARTUP });
  await bag.getByRole('button', { name: 'Wren has it already' }).click();
  await expect(bag).toBeHidden();
  expect(service.lagerOf(1).items.map((item) => [item.name, item.place])).toContainEqual(['Bag of Holding', 'Wren']);
  const changesAlert = bram.getByRole('dialog', { name: 'MPMB says What changed' });
  await bram.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await bram.getByRole('tab', { name: 'Inventory' }).click();
  const magicCard = bram.locator('section.panel').filter({ has: bram.locator('#magic-title') });
  await expect(magicCard).toBeVisible();
  await expect(magicCard).not.toContainText('Bag of Holding');
});

test('the drawing is whole, a rolled number stays through the next reads, and who lost a tie is out to the end', async ({
  browser,
}) => {
  const service = table();
  const bram = await device(browser, service, 'Bram');
  const reply = (player: string, roll: number | null, rolling = true) =>
    ({ player, answer: 'want', roll, rolling }) as const;
  const offer: Offer = {
    id: 1,
    campaign: 1,
    name: 'Cloak of Protection',
    rarity: '',
    note: '',
    by: 'Mara',
    to: null,
    state: 'open',
    winner: null,
    round: 1,
    created: Date.now(),
    updated: Date.now(),
    replies: [{ player: 'Bram', answer: null, roll: null, rolling: false }],
  };
  service.offers.offers.push(offer);
  // The drawing is whole: the window's scrolling body once cut its top off.
  const picture = bram.getByRole('dialog', { name: 'Mara hands out Cloak of Protection' }).locator('.picture');
  await expect(picture).toBeVisible();
  const cut = await picture.evaluate(
    (own) => own.closest('.body')!.getBoundingClientRect().top - own.getBoundingClientRect().top,
  );
  expect(cut).toBeLessThanOrEqual(0);

  offer.state = 'rolling';
  offer.replies = [reply('Bram', null), reply('Cora', null), reply('Dain', null, false)];
  const roll = bram.getByRole('dialog', { name: 'Mara hands out Roll off for Cloak of Protection' });
  await expect(roll.locator('.die')).toHaveText(['', '']);
  await expect(roll.locator('.others')).toHaveText('Dain: Out');

  // Cora's number comes in: her die rolls in, and the reads after it leave it alone (they once cut its tumble short).
  offer.replies = [reply('Bram', null), reply('Cora', 14), reply('Dain', null, false)];
  await expect(roll.locator('.die')).toHaveText(['', '14']);
  await expect(roll.locator('.die .fresh')).toHaveCount(1);
  await twoReads(bram);
  await expect(roll.locator('.die .fresh')).toHaveCount(1);

  Object.assign(offer, { state: 'won', winner: 'Cora' } satisfies Partial<Offer>);
  offer.replies = [reply('Bram', 3), reply('Cora', 14), reply('Dain', null, false)];
  const decided = bram.getByRole('dialog', { name: 'Cloak of Protection Hand-out decided' });
  await expect(decided.locator('.die')).toHaveText(['3', '14']);
  await expect(decided.locator('.others')).toHaveText('Dain: Out');
});
