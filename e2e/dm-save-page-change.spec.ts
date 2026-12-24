// A page change during a save in the game master's area: when the save is done, the page the player went to stays,
// instead of the one the save would show (the saved monster, the new encounter, the fight). The same while a campaign
// file is read, unless the page belongs to another campaign than the file's, which is open then.
/* eslint-disable ts-patterns/no-magic-numbers -- the held-back time and the waits around it */
import { expect, test, type Page } from '@playwright/test';

const HELD_MS = 800;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(`{
    // window.holdWrites: every write's "done" comes that many milliseconds late.
    const addToTransaction = IDBTransaction.prototype.addEventListener;
    IDBTransaction.prototype.addEventListener = function (type, listener, options) {
      const held = window.holdWrites;
      if (type === 'complete' && this.mode === 'readwrite' && this.objectStoreNames.contains('monsters')) {
        addToTransaction.call(this, type, () => (window.monstersWritten = true));
      }
      if (type !== 'complete' || this.mode !== 'readwrite' || !held) {
        return addToTransaction.call(this, type, listener, options);
      }
      return addToTransaction.call(this, type, (event) => setTimeout(() => listener(event), held), options);
    };
    // window.leaveOnMonsters: the first read of the own monsters after a write changes the page just before it answers,
    // the last step of a monster's save. Not the area's own first read: on a slow machine it comes this late too, and
    // the page would change before the save, with the text unsaved. The page's own "hashchange" comes only after the
    // save is done, as with a tap that falls into that gap.
    const addToRequest = IDBRequest.prototype.addEventListener;
    IDBRequest.prototype.addEventListener = function (type, listener, options) {
      if (type !== 'success' || !window.leaveOnMonsters || !window.monstersWritten || this.source?.name !== 'monsters') {
        return addToRequest.call(this, type, listener, options);
      }
      const to = window.leaveOnMonsters;
      window.leaveOnMonsters = null;
      return addToRequest.call(this, type, (event) => {
        location.hash = to;
        listener(event);
      }, options);
    };
  }`);
});

const tab = (page: Page, name: string) => page.locator('nav.tabs').getByRole('link', { name, exact: true });

/** Waits past the held write, then checks the page is still the one asked for. */
async function staysAt(page: Page, url: RegExp): Promise<void> {
  await page.waitForTimeout(HELD_MS + 700);
  await expect(page).toHaveURL(url);
}

test('a monster saved and left at once stays left', async ({ page }) => {
  await page.goto('./#/dm/new');
  await page.locator('textarea').first().fill('Fog Seer\nMedium Humanoid, CR 5\nAC 14, HP 60 (8d8+24), Speed 9 m');
  await page.evaluate(`window.leaveOnMonsters = '#/dm/encounters'`);
  await page.getByRole('button', { name: 'Save monster' }).click();
  await staysAt(page, /#\/dm\/encounters$/);
  await expect(page.getByRole('button', { name: '+ New' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // It was kept all the same.
  await tab(page, 'Monsters').click();
  await expect(page.getByText('Fog Seer').first()).toBeVisible();
});

test('a new encounter left at once stays left', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await expect(page.getByRole('button', { name: '+ New' })).toBeEnabled();
  await page.evaluate(`window.holdWrites = ${HELD_MS}`);
  await page.getByRole('button', { name: '+ New' }).click();
  await tab(page, 'Monsters').click();
  await staysAt(page, /#\/dm\/monsters$/);
});

test('a fight begun and left at once stays left, and is running', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const monsters = page.getByRole('dialog', { name: 'Add monsters' });
  await monsters.getByLabel('Search').fill('Giant Crab');
  await monsters.getByRole('button', { name: 'Add Giant Crab', exact: true }).click();
  await monsters.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Start the fight' }).click();
  await page.evaluate(`window.holdWrites = ${HELD_MS}`);
  await page.getByRole('button', { name: 'Begin round 1' }).click();
  await tab(page, 'Monsters').click();
  await staysAt(page, /#\/dm\/monsters$/);
  await tab(page, 'Fight').click();
  await expect(page.locator('.order .row').filter({ hasText: 'Giant Crab' })).toHaveCount(1);
});

test('an encounter deleted and left at once stays left', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByRole('button', { name: 'Delete encounter' }).click();
  await page.evaluate(`window.holdWrites = ${HELD_MS}`);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await tab(page, 'Monsters').click();
  await staysAt(page, /#\/dm\/monsters$/);
});

/** Two encounters in the first campaign, then a file with another campaign picked, its text not read yet. */
async function fileOnItsWay(page: Page): Promise<void> {
  await page.goto('./#/dm/encounters');
  for (const name of ['The mill', 'The ford']) {
    await page.getByRole('button', { name: '+ New' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('New encounter');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Name', { exact: true }).press('Tab');
    await expect(page.getByRole('link', { name })).toBeVisible();
  }
  await page.evaluate(`{
    const read = File.prototype.text;
    const wait = new Promise((resolve) => (window.letRead = resolve));
    File.prototype.text = function () { return wait.then(() => read.call(this)); };
  }`);
  const campaign = {
    id: 'camp:bell',
    name: 'The Drowned Bell',
    party: ['Mira'],
    start: 'all',
    created: '2026-12-01T18:00:00.000Z',
  };
  const file = JSON.stringify({ format: 'mpmb-web-dm', version: 3, campaign, monsters: [], encounters: [] });
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(file) });
}

test('a page of the campaign from before makes room for the file, also one opened while it was read', async ({
  page,
}) => {
  await fileOnItsWay(page);
  const before = page.url();
  await page.getByRole('link', { name: 'The mill' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('The mill');
  expect(page.url()).not.toBe(before);
  await page.evaluate('window.letRead()');
  await expect(page.getByText('Loaded: the campaign "The Drowned Bell"')).toBeVisible();
  await expect(page).toHaveURL(/#\/dm\/encounters$/);
  // A reload stays with the campaign from the file.
  await page.reload();
  await expect(page.getByText('The Drowned Bell · Encounters')).toBeVisible();
});

test('the monsters opened while a campaign file was read stay open', async ({ page }) => {
  await fileOnItsWay(page);
  await tab(page, 'Monsters').click();
  await page.evaluate('window.letRead()');
  await staysAt(page, /#\/dm\/monsters$/);
  await tab(page, 'Session').click();
  await expect(page.getByLabel('Campaign', { exact: true }).locator('option:checked')).toHaveText('The Drowned Bell');
});
