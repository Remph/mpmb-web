/* eslint-disable ts-patterns/no-magic-numbers -- sums of gold are the test data */
// The Lager's gold and its note, typed and then left without leaving the box first: Escape closes the panel, the
// browser's Back leaves the character. Firefox says nothing to a box that goes away like this; Chrome says `blur` and
// `change` while the page is being changed. In both the typed text counts, and counts once.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { applyOps, EMPTY_LAGER } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';
import { openInventory } from './inventory.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** Longer than a change takes to go out: a second booking of the same gold would be there by then. */
const SETTLED = 1_500;

async function openLager(page: Page) {
  await (await openInventory(page, STARTUP)).getByRole('button', { name: 'Open the Lager' }).click();
  const panel = page.getByRole('dialog', { name: 'Lager' });
  return {
    panel,
    gold: panel.getByRole('textbox', { name: 'Gold in the Lager' }),
    note: panel.getByRole('textbox', { name: 'Note on the gold' }),
  };
}

test('gold and its note typed, then Escape or Back: both are kept, and the gold counts once', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  service.lager = applyOps(EMPTY_LAGER, [{ op: 'gold', by: 10_000 }], 'Bram', service.now);
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await connect(page, 'Laptop');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  let { panel, gold, note } = await openLager(page);
  await expect(gold).toHaveValue('100');
  await gold.fill('+50');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect.poll(() => service.lager.copper).toBe(15_000);
  await page.waitForTimeout(SETTLED);
  expect(service.lager.copper).toBe(15_000);

  // Enter books it; closing the panel afterwards doesn't book it again.
  ({ panel, gold, note } = await openLager(page));
  await expect(gold).toHaveValue('150');
  await gold.fill('+50');
  await gold.press('Enter');
  await expect(gold).toHaveValue('200');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.waitForTimeout(SETTLED);
  expect(service.lager.copper).toBe(20_000);

  ({ panel, gold, note } = await openLager(page));
  await note.fill('Half of it is owed to the smith');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect.poll(() => service.lager.goldNote).toBe('Half of it is owed to the smith');

  // A text that is no sum changes nothing.
  ({ panel, gold, note } = await openLager(page));
  await expect(note).toHaveValue('Half of it is owed to the smith');
  await gold.fill('lots');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.waitForTimeout(SETTLED);
  expect(service.lager.copper).toBe(20_000);

  // The browser's Back leaves the play view with the panel still open.
  ({ panel, gold, note } = await openLager(page));
  await gold.fill('+50');
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect.poll(() => service.lager.copper).toBe(25_000);
  await page.waitForTimeout(SETTLED);
  expect(service.lager.copper).toBe(25_000);
  expect(errors).toEqual([]);
  await context.close();
});
