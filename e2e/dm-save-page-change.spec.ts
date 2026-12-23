// A page change during a save in the game master's area: when the save is done, the page the player went to stays,
// instead of the one the save would show (the saved monster, the new encounter, the fight).
/* eslint-disable ts-patterns/no-magic-numbers -- the held-back time and the waits around it */
import { expect, test, type Page } from '@playwright/test';

const HELD_MS = 800;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(`{
    // window.holdWrites: every write's "done" comes that many milliseconds late.
    const addToTransaction = IDBTransaction.prototype.addEventListener;
    IDBTransaction.prototype.addEventListener = function (type, listener, options) {
      const held = window.holdWrites;
      if (type !== 'complete' || this.mode !== 'readwrite' || !held) {
        return addToTransaction.call(this, type, listener, options);
      }
      return addToTransaction.call(this, type, (event) => setTimeout(() => listener(event), held), options);
    };
    // window.leaveOnMonsters: the next read of the own monsters changes the page just before it answers, the last
    // step of a monster's save. The page's own "hashchange" comes only after the save is done, as with a tap that
    // falls into that gap.
    const addToRequest = IDBRequest.prototype.addEventListener;
    IDBRequest.prototype.addEventListener = function (type, listener, options) {
      if (type !== 'success' || !window.leaveOnMonsters || this.source?.name !== 'monsters') {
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
  await staysAt(page, /#\/dm$/);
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
  await staysAt(page, /#\/dm$/);
  await tab(page, 'Fight').click();
  await expect(page.locator('.order .row').filter({ hasText: 'Giant Crab' })).toHaveCount(1);
});
