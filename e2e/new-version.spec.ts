// A new version of the app while a page is open: a strip offers the reload, which keeps everything typed. Until then the
// old page goes on with its own files, also those it needs for the first time and the server doesn't have any more.
import { expect, test as base, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';
import { currentCharacter } from './reference.ts';
import { Releases } from './releases.ts';
import { openRestored } from './restore.ts';

const STARTUP = 120_000;

const test = base.extend<{ releases: Releases; context: BrowserContext }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright wants the pattern
  releases: async ({}, use) => {
    const releases = await Releases.start();
    await use(releases);
    releases.stop();
  },
  context: async ({ browser, releases }, use) => {
    const context = await browser.newContext({ baseURL: releases.url, reducedMotion: 'reduce' });
    await use(context);
    await context.close();
  },
});

// Strings, not functions: this file is type-checked with Node's types, which have no `navigator`.
const SERVED_BY_WORKER = 'navigator.serviceWorker.controller !== null';
const SCRIPT = `document.querySelector('script[type="module"]').src`;
/** The page comes back into view, as when the player changes back to its tab: it asks for a new version then. */
const COME_BACK = `document.dispatchEvent(new Event('visibilitychange'))`;

const strip = (page: Page) => page.getByRole('status').filter({ hasText: 'New app version' });

/** Asks for a new version and waits for the answer, which is also that of an ask still under way. */
const ASKED = `navigator.serviceWorker.getRegistration().then((worker) => worker.update()).then(() => true)`;

/** Puts a new version online, and has the open page find it. */
async function release(page: Page, releases: Releases): Promise<void> {
  // Chrome gives an ask that starts during another one the other's answer, which here would be "nothing new".
  await page.evaluate(ASKED);
  releases.release();
  await page.evaluate(COME_BACK);
}

/** A tap that leaves the cursor where it is, as on an iPad: a real click would move it, and the box would be left. */
const tapOnly = (button: Locator) => button.evaluate((b: { click: () => void }) => b.click());

test('the reload keeps what was just typed, and until then the old page opens its own screens', async ({
  page,
  context,
  releases,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openRestored(page, { name: 'Paladin', data: currentCharacter('paladin8-warlock2') });
  await page.waitForFunction(SERVED_BY_WORKER, null, { timeout: STARTUP });
  const old = await page.evaluate(SCRIPT);
  await page.evaluate(COME_BACK);
  await expect(strip(page)).toHaveCount(0);

  await release(page, releases);
  await expect(strip(page)).toBeVisible({ timeout: STARTUP });

  // The Build screen's script, needed for the first time: the server has it no more, and there is no network.
  await context.setOffline(true);
  const play = await page.evaluate('location.hash');
  await page.evaluate(`location.hash = '${String(play)}/build'`);
  await expect(page.getByRole('navigation', { name: 'Steps' })).toBeVisible({ timeout: STARTUP });
  await page.evaluate(`location.hash = '${String(play)}'`);
  await page.getByRole('tab', { name: 'Inventory' }).click();
  const gold = page.locator('.coin.gp input');
  await gold.fill('4321');

  // The new version is stored: the reload needs no network either.
  await tapOnly(strip(page).getByRole('button', { name: 'Reload' }));
  await page.waitForFunction(`${SCRIPT} !== '${String(old)}'`, null, { timeout: STARTUP });
  await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: STARTUP });
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await expect(gold).toHaveValue('4321');
  await expect(strip(page)).toHaveCount(0);

  // The only page open runs the new version: the old one's files go.
  await expect.poll(() => page.evaluate('caches.keys().then((names) => names.length)')).toBe(1);
  expect(errors).toEqual([]);
});

test('while the new page is on its way, the old one takes nothing more that it could not store', async ({
  page,
  releases,
}) => {
  await openRestored(page, { name: 'Paladin', data: currentCharacter('paladin8-warlock2') });
  await page.waitForFunction(SERVED_BY_WORKER, null, { timeout: STARTUP });
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await release(page, releases);
  await expect(strip(page)).toBeVisible({ timeout: STARTUP });
  const old = await page.evaluate(SCRIPT);
  releases.slow = new Promise((resolve) => setTimeout(resolve, 2_500));
  // By script, from inside the page: Playwright itself waits for the navigation before it does anything more.
  await page.evaluate(`{
    document.querySelector('.edge-strip button').click();
    setTimeout(() => {
      const box = document.querySelector('.coin.gp input');
      box.focus();
      const { x, y } = box.getBoundingClientRect();
      const taken = [document.activeElement === box, document.elementFromPoint(x + 5, y + 5) === box];
      localStorage.setItem('taken', JSON.stringify(taken));
    }, 1500);
  }`);
  await page.waitForFunction(`${SCRIPT} !== '${String(old)}'`, null, { timeout: STARTUP });
  expect(await page.evaluate(`localStorage.getItem('taken')`)).toBe('[false,false]');
  await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: STARTUP });
  await expect(page.locator('body')).not.toHaveAttribute('inert');
});

test('the browser’s Back to an old page still brings the strip', async ({ page, releases }) => {
  await page.goto('./');
  await page.waitForFunction(SERVED_BY_WORKER, null, { timeout: STARTUP });
  const old = await page.evaluate(SCRIPT);
  await release(page, releases);
  await expect(strip(page)).toBeVisible({ timeout: STARTUP });
  await page.goto('about:blank');
  await page.goBack();
  // The browser's own copy of the page, in charge of the new version's worker from the start.
  await page.waitForFunction(`${SCRIPT} === '${String(old)}'`, null, { timeout: STARTUP });
  await expect(strip(page)).toBeVisible();
});

test('hidden, the strip stays away until the next version, and the Sheet menu keeps the reload', async ({
  page,
  releases,
}) => {
  await openRestored(page, { name: 'Wizard', data: currentCharacter('wizard10-evoker') });
  await page.waitForFunction(SERVED_BY_WORKER, null, { timeout: STARTUP });
  await release(page, releases);
  await strip(page).getByRole('button', { name: 'Hide until the next version' }).click({ timeout: STARTUP });
  await expect(strip(page)).toHaveCount(0);
  await release(page, releases);
  await expect(strip(page)).toBeVisible({ timeout: STARTUP });
  await strip(page).getByRole('button', { name: 'Hide until the next version' }).click();

  const old = await page.evaluate(SCRIPT);
  await page.getByRole('button', { name: 'Sheet menu' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reload New app version' }).click();
  await page.waitForFunction(`${SCRIPT} !== '${String(old)}'`, null, { timeout: STARTUP });
  await expect(page.getByRole('heading', { name: 'Wizard' })).toBeVisible({ timeout: STARTUP });
});

test('a monster not saved yet is asked about before the reload', async ({ page, releases }) => {
  await page.goto('./#/dm/monsters');
  await page.waitForFunction(SERVED_BY_WORKER, null, { timeout: STARTUP });
  await page.evaluate(`location.hash = '#/dm/new'`);
  const text = page.getByRole('textbox').first();
  await text.fill('Marsh Lurker\nMedium Beast, Unaligned');
  await release(page, releases);
  const old = await page.evaluate(SCRIPT);
  await strip(page).getByRole('button', { name: 'Reload' }).click({ timeout: STARTUP });
  const question = page.getByRole('dialog', { name: 'Not saved yet' });
  await question.getByText('Keep editing').click();
  await expect(text).toHaveValue(/Marsh Lurker/);
  expect(await page.evaluate(SCRIPT)).toBe(old);
  await strip(page).getByRole('button', { name: 'Reload' }).click();
  await question.getByRole('button', { name: 'Throw it away' }).click();
  await page.waitForFunction(`${SCRIPT} !== '${String(old)}'`, null, { timeout: STARTUP });
});

test('"Your turn" goes first: the new version waits for its place', async ({ page, context, releases }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  service.addPlayer('Mara', 'cedar-falcon-moss-tide');
  const campaign = service.addCampaign('Ashfall', 'Mara', ['Anna']);
  await routeSync(context, service);
  await connect(page, 'Laptop');
  await page.waitForFunction(SERVED_BY_WORKER, null, { timeout: STARTUP });
  await release(page, releases);
  await expect(strip(page)).toBeVisible({ timeout: STARTUP });

  service.turns.turns.push({
    campaign,
    round: 1,
    // Anna, the first player.
    now: 1,
    nowName: 'Wren',
    next: null,
    nextName: '',
    updated: Date.now(),
  });
  await expect(page.getByText('Wren · round 1')).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Hide until the next turn' }).click();
  await expect(strip(page)).toBeVisible();
});
