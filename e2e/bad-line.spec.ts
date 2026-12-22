// A line that loses requests, in a real browser: the character list and the Lager stay usable, and nothing is lost or
// counted twice. The stand-in sync service (test/fake-sync.ts) gives no answer (`silent`) or fails at once (`offline`).
import { gunzipSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { applyOps, EMPTY_LAGER, IN_LAGER } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** Something waiting goes out within the retry's or the sync's pace plus a moment. */
const SENT = 40_000;
const IRON = 10;

/** Anna's laptop with one character, open, on a service whose Lager has 10 iron ore and a pair of goggles. */
async function table(browser: Browser) {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  service.lager = applyOps(
    EMPTY_LAGER,
    [
      { op: 'addGroup', id: 'm', name: 'Materials', kind: 'count' },
      { op: 'add', id: 'iron', group: 'm', name: 'Iron Ore', count: IRON, place: '', note: '' },
      { op: 'addGroup', id: 'g', name: 'Magic items', kind: 'place' },
      { op: 'add', id: 'gog', group: 'g', name: 'Goggles of Night', count: 1, place: IN_LAGER, note: '' },
    ],
    'Bram',
    service.now,
  );
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await connect(page, 'Laptop');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('Eskil');
  await name.press('Tab');
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  await expect(page.getByText('✓ Synced', { exact: true })).toBeVisible({ timeout: SENT });
  return { service, context, page, errors };
}

/** A character's copy as the service keeps it: "gz:" and its JSON, gzipped, in base64. */
const unpacked = (data: string): string => gunzipSync(Buffer.from(data.replace(/^gz:/, ''), 'base64')).toString();

const iron = (service: FakeSync): number | undefined => service.lager.items.find((item) => item.id === 'iron')?.count;

async function openLager(page: Page) {
  await page.getByRole('tab', { name: 'Inventory' }).click({ timeout: STARTUP });
  await page.getByRole('region', { name: 'Lager' }).getByRole('button', { name: 'Open the Lager' }).click();
  return page.getByRole('dialog', { name: 'Lager' });
}

test('a character opens from this device when the sync gives no answer, and syncs once it does', async ({
  browser,
}) => {
  const { service, context, page, errors } = await table(browser);
  await page.getByRole('link', { name: /Characters/ }).click();
  const card = page.locator('.characters li').first();
  await expect(card).toBeVisible();

  service.silent = true;
  const height = (await card.boundingBox())?.height;
  await card.locator('a.card').click();
  await expect(card.getByText('Opening …')).toBeVisible();
  expect((await card.boundingBox())?.height).toBe(height);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible({ timeout: STARTUP });
  await page.getByRole('tab', { name: 'Notes' }).click();
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.fill('Written on a bad line');
  await notes.blur();

  service.silent = false;
  await expect(page.getByText('✓ Synced', { exact: true })).toBeVisible({ timeout: SENT });
  const saved = [...(service.characters.get(1)?.values() ?? [])].map((character) => unpacked(character.data));
  expect(saved).toEqual([expect.stringContaining('Written on a bad line')]);
  expect(errors).toEqual([]);
  await context.close();
});

test('Lager changes wait for the connection, also over a reload, and count once; Take gives up and says so', async ({
  browser,
}) => {
  const { service, context, page, errors } = await table(browser);
  let panel = await openLager(page);
  const more = () => panel.getByRole('button', { name: 'Iron Ore: More' });
  await expect(more()).toBeEnabled();

  service.offline = true;
  await more().click();
  await more().click();
  await more().click();
  await expect(panel.getByText('Bad connection: 3 changes waiting')).toBeVisible();
  await expect(more()).toBeEnabled();
  expect(iron(service)).toBe(IRON);

  // Take needs an answer: none, so the sheet stays as it was and the goggles are still in the Lager.
  await panel.getByRole('button', { name: /^Goggles of Night/ }).click();
  await page.getByRole('button', { name: /^Take into/ }).click();
  await expect(panel.getByText('The last change may not have got through')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Where is Goggles of Night?' })).toHaveText('Lager');

  // A page loaded anew still has them, and sends them once the service answers.
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Inventory' })).toBeVisible({ timeout: STARTUP });
  service.offline = false;
  await expect.poll(() => iron(service), { timeout: SENT }).toBe(IRON + 3);
  panel = await openLager(page);
  await expect(panel.getByRole('button', { name: 'Where is Goggles of Night?' })).toHaveText('Lager');
  await more().click();
  await expect.poll(() => iron(service)).toBe(IRON + 4);
  expect(errors).toEqual([]);
  await context.close();
});
