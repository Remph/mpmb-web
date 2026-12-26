// "Your turn" in real browsers on the stand-in sync service (test/fake-sync.ts): the game master says who plays whom
// once, then each turn of the fight shows on the players' devices as "Your turn" or "You're next", and the bars go
// when the fight ends. Made-up names only.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { beginAnyway, encounterStored } from './dm-prepare.ts';
import { NO_GUIDE } from './no-guide.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { routeSync } from './fake-service.ts';

const CODES = { Mara: 'cedar-falcon-moss-tide', Bram: 'amber-quill-stone-fern', Cora: 'lumen-harbor-twig-salt' };

/** A device of one player, signed in with their code on the start page. */
async function device(
  browser: Browser,
  service: FakeSync,
  name: keyof typeof CODES,
  reducedMotion: 'reduce' | 'no-preference' = 'reduce',
): Promise<Page> {
  const context = await browser.newContext({ storageState: NO_GUIDE, reducedMotion });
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

/** The game master prepares an encounter with a goblin and starts it: Wren, the goblin, then cora. */
async function startFight(mara: Page): Promise<void> {
  await mara.goto('./#/dm/encounters');
  await mara.getByRole('button', { name: '+ New' }).click();
  await encounterStored(mara);
  // The page of the encounter before stays until the new one is stored; only the new one's name is picked.
  await expect(mara.getByLabel('Name', { exact: true })).toBeFocused();
  await mara.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = mara.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await mara.getByRole('button', { name: '+ Type a name' }).click();
  await mara.getByLabel('Names, separated by commas').fill('Wren, cora');
  await mara.getByRole('button', { name: 'Done' }).click();
  await mara.getByRole('button', { name: 'Start the fight' }).click();
  const initiative = mara.getByRole('dialog', { name: 'Initiative' });
  await initiative.getByLabel('Initiative of Wren').fill('18');
  await initiative.getByLabel('Initiative of Goblin Warrior').fill('12');
  await initiative.getByLabel('Initiative of cora').fill('9');
  await initiative.getByRole('button', { name: 'Begin round 1' }).click();
}

/** A player's bar, whatever it says. */
const bar = (page: Page) => page.getByRole('status').filter({ hasText: /Your turn|You’re next/ });

test('each turn of the fight shows on the device of whoever plays it, and goes when the fight ends', async ({
  browser,
}) => {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  const mara = await device(browser, service, 'Mara');
  const bram = await device(browser, service, 'Bram');
  const cora = await device(browser, service, 'Cora');

  await startFight(mara);

  // Off until the game master says who plays whom; nothing goes out before.
  const party = mara.getByRole('complementary');
  await expect(party).toContainText('Players don’t see on their devices whose turn it is.');
  expect(service.turns.turns).toEqual([]);
  await party.getByRole('button', { name: 'Who plays whom' }).click();
  const cast = mara.getByRole('dialog', { name: 'Your turn on players’ devices Who plays whom' });
  // A party name that is a player's name is that player already; the rest is picked.
  await expect(cast.getByRole('combobox', { name: 'cora', exact: true })).toHaveValue('Cora');
  await expect(cast.getByRole('combobox', { name: 'Wren', exact: true })).toHaveValue('');
  await cast.getByRole('combobox', { name: 'Wren', exact: true }).selectOption('Bram');
  await cast.getByRole('button', { name: 'Save' }).click();
  await expect(party).toContainText('Your turn goes to the devices in Ashfall.');

  await expect(bar(bram)).toContainText('Your turn Wren · round 1');
  await expect(bar(cora)).toHaveCount(0);

  await mara.getByRole('button', { name: /^Next turn/ }).click();
  await expect(bar(cora)).toContainText('You’re next after Goblin Warrior · round 1');
  await expect(bar(bram)).toHaveCount(0);

  // Hidden, it stays hidden until the turn moves on.
  await bar(cora).getByRole('button', { name: 'Hide until the next turn' }).click();
  await expect(bar(cora)).toHaveCount(0);
  await mara.getByRole('button', { name: /^Next turn/ }).click();
  await expect(bar(cora)).toContainText('Your turn cora · round 1');
  await expect(bar(bram)).toContainText('You’re next after cora · round 1');

  await mara.getByRole('button', { name: 'End the fight' }).click();
  await mara.getByRole('button', { name: 'End it' }).click();
  await expect(bar(bram)).toHaveCount(0);
  await expect(bar(cora)).toHaveCount(0);
  expect(service.turns.turns).toEqual([]);
});

test('a fight run from two tabs: the players see its last turn, whichever tab it came from', async ({ browser }) => {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  const mara = await device(browser, service, 'Mara');
  await mara.goto('./#/dm/encounters');
  await mara.evaluate(
    `localStorage.setItem('mpmb-web.dm', JSON.stringify({ turns: { on: true, campaign: 1, cast: { 1: { Wren: 'Bram' } } } }))`,
  );
  await mara.reload();
  await startFight(mara);
  const turn = () => service.turns.turns[0]?.nowName ?? 'none';
  const onTurn = (page: Page) => page.locator('.order [aria-current]');
  await expect.poll(turn).toBe('Wren');

  const second = await mara.context().newPage();
  await second.goto('./#/dm/fight');
  await second.getByRole('button', { name: /^Next turn/ }).click();
  await expect.poll(turn).toBe('Goblin Warrior');
  // Back to the turn this tab sent last: the service has the other tab's by now.
  await expect(onTurn(mara)).toContainText('Goblin Warrior');
  await mara.getByRole('button', { name: 'Back', exact: true }).click();
  await expect.poll(turn).toBe('Wren');

  // The second tab ends this fight and the next one, while the first shows something else.
  const end = async () => {
    await expect(onTurn(second)).toContainText('Wren');
    await second.getByRole('button', { name: 'End the fight' }).click();
    await second.getByRole('button', { name: 'End it' }).click();
    await expect.poll(turn).toBe('none');
  };
  await mara.getByRole('link', { name: 'Monsters', exact: true }).click();
  await end();
  await mara.bringToFront();
  await startFight(mara);
  await expect.poll(turn).toBe('Wren');
  await mara.getByRole('link', { name: 'Monsters', exact: true }).click();
  await end();
  await mara.context().close();
});

/**
 * A page that hears of another tab's changes only when the test says so (`hear`), as it does on a slow device. For the
 * pages loaded from here on.
 */
async function hardOfHearing(page: Page): Promise<{ stop: () => Promise<void>; hear: () => Promise<void> }> {
  await page.addInitScript(`{
    let held = null;
    const { get, set } = Object.getOwnPropertyDescriptor(BroadcastChannel.prototype, 'onmessage');
    Object.defineProperty(BroadcastChannel.prototype, 'onmessage', {
      configurable: true,
      get,
      set(listener) {
        set.call(this, (event) => (held ? held.push(() => listener.call(this, event)) : listener.call(this, event)));
      },
    });
    window.stopHearing = () => { held = []; };
    window.hearAgain = () => { const missed = held; held = null; missed.forEach((tell) => tell()); return missed.length; };
  }`);
  return {
    stop: () => page.evaluate('stopHearing()'),
    hear: async () => expect(await page.evaluate('hearAgain()')).toBeGreaterThan(0),
  };
}

test('a fight begun before this tab heard that another one ended the last: the players see its first turn', async ({
  browser,
}) => {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  const mara = await device(browser, service, 'Mara');
  const ears = await hardOfHearing(mara);
  await mara.goto('./#/dm/encounters');
  await mara.evaluate(
    `localStorage.setItem('mpmb-web.dm', JSON.stringify({ turns: { on: true, campaign: 1, cast: { 1: { Wren: 'Bram' } } } }))`,
  );
  await mara.reload();
  await startFight(mara);
  const turn = () => service.turns.turns[0]?.nowName ?? 'none';
  await expect.poll(turn).toBe('Wren');

  const second = await mara.context().newPage();
  await second.goto('./#/dm/fight');
  await ears.stop();
  await second.getByRole('button', { name: 'End the fight' }).click();
  await second.getByRole('button', { name: 'End it' }).click();
  await expect.poll(turn).toBe('none');

  // The same party in the same order: the new fight's first turn looks just like the last one's.
  await mara.bringToFront();
  await startFight(mara);
  await expect.poll(turn).toBe('Wren');

  // Hearing of the last fight's end now doesn't end the new one.
  await ears.hear();
  await mara.getByRole('button', { name: /^Next turn/ }).click();
  await expect.poll(turn).toBe('Goblin Warrior');
  await mara.context().close();
});

test('a turn sent while the service is away arrives once it is back, the bar stays off paper and goes with the code', async ({
  browser,
}) => {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  const mara = await device(browser, service, 'Mara');
  const bram = await device(browser, service, 'Bram');

  // The page opens before the service can be reached: the panel says so, and asks again by itself.
  service.offline = true;
  await mara.goto('./#/dm/encounters');
  await mara.evaluate(
    `localStorage.setItem('mpmb-web.dm', JSON.stringify({ turns: { on: true, campaign: 1, cast: { 1: { Wren: 'Bram' } } } }))`,
  );
  await mara.reload();
  await startFight(mara);
  const party = mara.getByRole('complementary');
  await expect(party).toContainText('Not sent: the sync service doesn’t answer.');
  service.offline = false;
  await expect(party).toContainText('Your turn goes to the devices in Ashfall.');
  await expect(bram.getByText('Wren · round 1')).toBeVisible();

  // It belongs to the screen, not to paper.
  await bram.emulateMedia({ media: 'print' });
  await expect(bram.getByText('Wren · round 1')).toBeHidden();
  await bram.emulateMedia({ media: 'screen' });
  await expect(bram.getByText('Wren · round 1')).toBeVisible();

  // "cora" was never picked under "Who plays whom", but is a player's name: she is next, as that window shows her.
  await mara.getByRole('button', { name: /^Next turn/ }).click();
  await expect.poll(() => service.turns.turns[0]?.next).toBe(3);
  await mara.getByRole('button', { name: /^Next turn/ }).click();
  await expect(bar(bram)).toContainText('You’re next after cora · round 1');

  // The end of the fight gets lost on the way: it goes out by itself, with no fight screen left to try again.
  service.offline = true;
  await mara.getByRole('button', { name: 'End the fight' }).click();
  await mara.getByRole('button', { name: 'End it' }).click();
  await expect(mara.getByRole('button', { name: 'End the fight' })).toHaveCount(0);
  service.offline = false;
  await expect(bar(bram)).toHaveCount(0);
  expect(service.turns.turns).toEqual([]);

  // A fight without Wren, saved under "Who plays whom": Bram still plays Wren in the next one.
  await mara.goto('./#/dm/encounters');
  await mara.getByRole('link', { name: /^New encounter/ }).click();
  await mara.getByRole('switch', { name: 'Wren' }).click();
  await expect(mara.getByRole('switch', { name: 'Wren' })).not.toBeChecked();
  await mara.getByRole('button', { name: 'Start the fight' }).click();
  await beginAnyway(mara);
  await party.getByRole('button', { name: 'Who plays whom' }).click();
  await mara.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  const cast = await mara.evaluate(`JSON.parse(localStorage.getItem('mpmb-web.dm')).turns.cast`);
  // cora was never picked: she goes with her player's name, or with what Sync says by then.
  expect(cast).toEqual({ '1': { Wren: 'Bram' } });

  // Signed out on this device, the last news goes too, though nothing reads it any more.
  const cora = await device(browser, service, 'Cora');
  // Now or next, as the goblin's initiative was rolled.
  await expect(bar(cora)).toContainText('round 1');
  await cora.getByRole('button', { name: 'Devices' }).click();
  await cora.getByRole('dialog').getByRole('button', { name: 'Forget this device' }).click();
  await cora.getByRole('dialog').getByRole('button', { name: 'Forget', exact: true }).click();
  await expect(cora.getByRole('button', { name: 'Type your code' })).toBeVisible();
  await expect(bar(cora)).toHaveCount(0);
});

/** The strip's and another element's edges in the window, as numbers to compare. */
const edges = async (page: Page, selector: string): Promise<{ top: number; bottom: number }> => {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, selector).not.toBeNull();
  return { top: box?.y ?? 0, bottom: (box?.y ?? 0) + (box?.height ?? 0) };
};

test('the strip covers nothing: at the bottom on a phone, at the top on a laptop, also when scrolled', async ({
  browser,
}) => {
  const service = new FakeSync();
  Object.entries(CODES).forEach(([name, code]) => service.addPlayer(name, code));
  service.addCampaign('Ashfall', 'Mara', ['Bram']);
  const bram = await device(browser, service, 'Bram');
  await bram.getByRole('button', { name: 'New character' }).click();
  await bram
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: 120_000 });
  await bram.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: 120_000 });
  await expect(bram.locator('.play')).toBeVisible({ timeout: 120_000 });
  // A new character's Actions come with the engine's answer, after the play view shows: on a busy machine they
  // arrived after the scroll to the page's end below, and the page grew under the strip.
  await expect(bram.getByRole('heading', { name: 'Actions', exact: true })).toBeVisible();
  await bram.setViewportSize({ width: 390, height: 700 });
  await expect(bram.locator('.tabbar')).toBeVisible();

  const { body } = service.handle('POST', 'https://sync.remph.de/login', {}, { code: CODES.Mara, device: 'Laptop' });
  const mara = { authorization: `Bearer ${(body as { token: string }).token}` };
  const turn = { round: 3, now: 'Bram', nowName: 'Wren', next: null, nextName: 'Goblin' };
  service.handle('PUT', 'https://sync.remph.de/turns/1', mara, turn);
  const strip = bram.getByText('Wren · round 3');
  await expect(strip).toBeVisible();

  // Phone: right on the places; hit points and the top bar stay where they were.
  expect((await edges(bram, '.edge-strip')).bottom).toBeCloseTo((await edges(bram, '.tabbar')).top, 0);
  // The page's end scrolls clear of it. The room under the page comes a frame after the strip, once its height is
  // measured: a scroll before that finds a page too short to scroll, and its end stays behind the strip.
  await expect
    .poll(() => bram.evaluate(`getComputedStyle(document.body).paddingBottom`))
    .toBe(`${await bram.evaluate(`document.querySelector('.edge-strip').offsetHeight`)}px`);
  await bram.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
  const end = await edges(bram, '.play > :last-child');
  expect(end.bottom).toBeLessThanOrEqual((await edges(bram, '.edge-strip')).top);

  // Laptop: along the top, still there when scrolled, and the column that sticks stops below it.
  await bram.setViewportSize({ width: 1280, height: 500 });
  await bram.evaluate('window.scrollTo(0, 0)');
  const top = await edges(bram, '.edge-strip');
  expect(top.top).toBe(0);
  expect((await edges(bram, 'header')).top).toBeGreaterThanOrEqual(top.bottom);
  await bram.evaluate('window.scrollTo(0, 200)');
  await expect(strip).toBeInViewport({ ratio: 1 });
  expect((await edges(bram, '.side.left')).top).toBeGreaterThanOrEqual(top.bottom);

  // Upright iPad, Build: a species picked while the details above the list are half behind the strip brings them out.
  const play = new URL(bram.url()).hash;
  await bram.setViewportSize({ width: 820, height: 700 });
  await bram.evaluate(`location.hash = '${play}/build'`);
  await bram
    .getByRole('button', { name: /Species/ })
    .first()
    .click();
  await expect(bram.locator('.catalog .detail')).toBeVisible();
  await bram.evaluate(
    "window.scrollTo(0, document.querySelector('.catalog .detail').getBoundingClientRect().top + window.scrollY - 20)",
  );
  expect((await edges(bram, '.catalog .detail')).top).toBeLessThan((await edges(bram, '.edge-strip')).bottom);
  await bram.locator('.catalog .list li button').first().click();
  await expect
    .poll(async () => (await edges(bram, '.catalog .detail')).top - (await edges(bram, '.edge-strip')).bottom)
    .toBeGreaterThanOrEqual(0);
  await bram.evaluate(`location.hash = '${play}'`);
  await expect(bram.locator('.play')).toBeVisible();

  // Hidden, it gives its room back.
  await bram.getByRole('button', { name: 'Hide until the next turn' }).click();
  await bram.evaluate('window.scrollTo(0, 0)');
  expect((await edges(bram, 'header')).top).toBe(0);
});

/** Every place the start page's header had from now on, and the room the strip kept at each. */
const WATCH_HEADER = `(() => {
  const header = document.querySelector('header');
  window.headerSeen = [];
  const look = () => {
    const room = parseFloat(document.documentElement.style.getPropertyValue('--turn-height')) || 0;
    window.headerSeen.push([Math.round(header.getBoundingClientRect().top), Math.round(room)]);
    requestAnimationFrame(look);
  };
  look();
})()`;

test('with motion the strip slides in and out, and the page and what sticks to its edge go along', async ({
  browser,
}) => {
  const service = new FakeSync();
  service.addPlayer('Mara', CODES.Mara);
  service.addPlayer('Bram', CODES.Bram);
  const campaign = service.addCampaign('Ashfall', 'Mara', ['Bram']);
  const bram = await device(browser, service, 'Bram', 'no-preference');
  await bram.evaluate(WATCH_HEADER);
  const strip = bram.locator('.edge-strip');
  const seen = async () => (await bram.evaluate('window.headerSeen.splice(0)')) as [top: number, room: number][];
  const between = (rows: [number, number][], full: number) => rows.filter(([top]) => top > 0 && top < full);

  service.turns.turns.push({
    campaign,
    round: 1,
    now: 2,
    nowName: 'Wren',
    next: null,
    nextName: '',
    updated: Date.now(),
  });
  await expect(strip).toHaveCSS('height', '46px');
  const arriving = await seen();
  const full = arriving.at(-1)?.[0] ?? 0;
  expect(full).toBeGreaterThan(0);
  expect(between(arriving, full).length).toBeGreaterThan(0);
  // The room is never ahead of the strip, not even for the first frame: it follows it, a pixel of rounding aside.
  expect(arriving.every(([top, room]) => room <= top + 1)).toBe(true);

  await strip.getByRole('button', { name: 'Hide until the next turn' }).click();
  await expect(strip).toHaveCount(0);
  await expect.poll(() => bram.evaluate(`document.documentElement.style.getPropertyValue('--turn-height')`)).toBe('');
  const leaving = await seen();
  expect(between(leaving, full).length).toBeGreaterThan(0);
  // The room is never given up while the strip still pushes the page down.
  expect(between(leaving, full).every(([, room]) => room > 0)).toBe(true);
});
