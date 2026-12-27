/* eslint-disable ts-patterns/no-magic-numbers -- counts, gold and sizes are the test data */
// The group's Lager in a real browser, on the stand-in sync service (test/fake-sync.ts): the line at the end
// of the Inventory tab, the side panel, adding (a new group, a second of the same material), moving an item, the
// gold, a change from another device showing within a poll, the last copy without a connection, folding, the filter,
// and a saved copy. Made-up items only.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { applyOps, type LagerFile } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';
import { openInventory } from './inventory.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** A change from elsewhere shows within the panel’s pace (VITE_POLL_MS in playwright.config.ts) plus a moment. */
const POLLED = 15_000;
/** A small phone: the panel is a bottom sheet there. */
const PHONE = { width: 360, height: 800 };

/**
 * Text boxes and selects in open windows whose text is under 16 px (phones zoom into them; e2e/phone.spec.ts has
 * the long story). A string, not a function: this file is type-checked with Node's types, which have no `document`.
 */
const SMALL_FIELDS = `[...document.querySelectorAll('dialog[open] input, dialog[open] textarea, dialog[open] select')]
  .filter((field) => !field.matches('[type=radio], [type=file]'))
  .filter((field) => field.getClientRects().length > 0 && parseFloat(getComputedStyle(field).fontSize) < 16)
  .map((field) => field.outerHTML.slice(0, 80))`;

test('the Lager: open it from the Inventory tab, add, move, count, and see what others change', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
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
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  // The line at the end of the tab, and the panel.
  const line = await openInventory(page);
  await expect(line).toContainText('shared by everyone who plays in it');
  await line.getByRole('button', { name: 'Open the Lager' }).click();
  const panel = page.getByRole('dialog', { name: 'Lager' });
  await expect(panel.getByText('The Lager is empty.')).toBeVisible();

  // The first item makes its group.
  await panel.getByRole('button', { name: '+ Add' }).click();
  let add = page.getByRole('dialog', { name: 'Add to the Lager' });
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Goggles of Night');
  await add.getByRole('textbox', { name: 'The new group’s name' }).fill('Magic items');
  await add.getByRole('button', { name: 'Add to the Lager' }).click();
  await expect(add).toBeHidden();
  await expect(panel.getByRole('button', { name: 'Where is Goggles of Night?' })).toHaveText('Lager');
  // This device's change reached the service: the head says so.
  await expect(panel.getByRole('status').filter({ hasText: 'Synced' })).toHaveText(/Synced just now/);

  // Materials: a group with counts; the same name again counts up instead of a second row.
  await panel.getByRole('button', { name: '+ Add' }).click();
  add = page.getByRole('dialog', { name: 'Add to the Lager' });
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Iron Ore');
  await add.getByRole('combobox', { name: 'Group' }).selectOption({ label: 'New group …' });
  await add.getByRole('textbox', { name: 'The new group’s name' }).fill('Materials');
  await add.getByRole('radio', { name: 'a count' }).check();
  // No whole number from 1: the window stays, with a hint at the box.
  const howMany = add.getByRole('textbox', { name: 'How many' });
  await howMany.fill('0');
  await add.getByRole('button', { name: 'Add to the Lager' }).click();
  await expect(howMany).toBeFocused();
  await expect(howMany).toHaveJSProperty('validationMessage', 'Type a whole number from 1 to 1000000.');
  await howMany.fill('3');
  await add.getByRole('button', { name: 'Add to the Lager' }).click();
  await panel.getByRole('button', { name: '+ Add' }).click();
  add = page.getByRole('dialog', { name: 'Add to the Lager' });
  await add.getByRole('combobox', { name: 'Group' }).selectOption({ label: 'Materials' });
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('iron ore');
  await expect(add.getByText('Iron Ore is in this group already (3).')).toBeVisible();
  await add.getByRole('textbox', { name: 'How many' }).fill('2');
  await add.getByRole('button', { name: 'Add 2 to Iron Ore' }).click();
  const materials = panel.getByRole('region', { name: 'Materials' });
  await expect(materials.getByRole('listitem')).toHaveCount(1);
  await expect(materials.getByRole('listitem')).toContainText('5');

  // A tap on the count types a new one.
  await materials.getByRole('button', { name: 'How many Iron Ore?' }).click();
  const pad = page.getByRole('dialog', { name: 'How many Iron Ore?' });
  await expect(pad.getByText('Now 5.')).toBeVisible();
  await page.keyboard.type('12');
  await pad.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => service.lager.items.find((item) => item.name === 'Iron Ore')?.count).toBe(12);

  // "Change several": − and + only collect changes until Apply sends them together.
  const several = panel.getByRole('button', { name: 'Change several' });
  await several.click();
  await expect(panel.getByText('The Lager changes only when you apply.')).toBeFocused();
  await expect(panel.getByRole('region', { name: 'Magic items' })).toBeHidden();
  await materials.getByRole('button', { name: 'Iron Ore: More' }).click();
  await materials.getByRole('button', { name: 'Iron Ore: More' }).click();
  await expect(materials.getByRole('listitem')).toContainText('12 → 14');
  await page.waitForTimeout(500);
  expect(service.lager.items.find((item) => item.name === 'Iron Ore')?.count).toBe(12);
  await panel.getByRole('button', { name: 'Apply (1)' }).click();
  await expect.poll(() => service.lager.items.find((item) => item.name === 'Iron Ore')?.count).toBe(14);
  await expect(several).toBeFocused();
  await expect(panel.getByRole('region', { name: 'Magic items' })).toBeVisible();
  // A typed count can go down too: back to 5 for the checks further on.
  await materials.getByRole('button', { name: 'How many Iron Ore?' }).click();
  await page.keyboard.type('5');
  await pad.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => service.lager.items.find((item) => item.name === 'Iron Ore')?.count).toBe(5);

  // Moving the ring to a character, and the gold.
  await panel.getByRole('button', { name: 'Where is Goggles of Night?' }).click();
  const where = page.getByRole('dialog', { name: 'Where is Goggles of Night?' });
  await where.getByRole('textbox', { name: 'With whom (a character)' }).fill('Aria');
  await where.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByRole('button', { name: 'Where is Goggles of Night?' })).toHaveText('Aria');
  const gold = panel.getByRole('textbox', { name: 'Gold in the Lager' });
  await gold.fill('1,234.5');
  await gold.press('Enter');
  await expect.poll(() => service.lager.copper).toBe(123_450);
  // A leading + or − changes it by that amount; text it can't read stays in the box with a hint.
  await gold.fill('+50');
  await gold.press('Enter');
  await expect.poll(() => service.lager.copper).toBe(128_450);
  await expect(gold).toHaveValue('1,284.5');
  await gold.fill('100 gp');
  await gold.press('Enter');
  await expect(panel.getByRole('alert')).toHaveText('Type a number, or + or − and an amount.');
  await expect(gold).toHaveValue('100 gp');
  // Someone else changes the gold meanwhile: the box shows the new sum, so the hint goes with the unread text.
  service.lager = {
    ...applyOps(service.lager, [{ op: 'gold', by: 1_000 }], 'Bram', service.now),
    version: service.lager.version + 1,
  };
  await expect(gold).toHaveValue('1,294.5', { timeout: POLLED });
  await expect(panel.getByRole('alert')).toBeHidden();
  await expect(gold).not.toHaveAttribute('aria-invalid', 'true');
  await gold.fill('lots');
  await gold.press('Enter');
  await expect(panel.getByRole('alert')).toBeVisible();
  // The same "+5" twice in a row (two finds) counts twice, and a tap elsewhere afterwards changes nothing.
  await gold.fill('+5');
  await gold.press('Enter');
  await expect.poll(() => service.lager.copper).toBe(129_950);
  await gold.fill('+5');
  await gold.press('Enter');
  await expect.poll(() => service.lager.copper).toBe(130_450);
  await expect(gold).toHaveValue('1,304.5');
  await panel.getByRole('heading', { name: 'Lager' }).click();
  // Leaving the box takes what's in it, like Enter.
  await gold.fill('-104.5');
  await panel.getByRole('heading', { name: 'Lager' }).click();
  await expect.poll(() => service.lager.copper).toBe(120_000);
  await expect(gold).toHaveValue('1,200');
  await expect(panel.getByRole('alert')).toBeHidden();
  expect(service.lager.items.map((item) => [item.name, item.place, item.count])).toEqual([
    ['Goggles of Night', 'Aria', 1],
    ['Iron Ore', '', 5],
  ]);

  // The quick "Add an item …" line adds on Enter only: a tap elsewhere keeps the half-typed name in the box.
  const quick = materials.getByRole('textbox', { name: 'Materials: Add an item …' });
  await quick.fill('Half-typed');
  await panel.getByRole('heading', { name: 'Lager' }).click();
  await expect(quick).toHaveValue('Half-typed');
  expect(service.lager.items).toHaveLength(2);
  await quick.fill('Silver Ore');
  await quick.press('Enter');
  await expect(materials.getByRole('listitem')).toHaveCount(2);
  await expect(quick).toHaveValue('');
  await expect.poll(() => service.lager.items.map((item) => item.name)).toContain('Silver Ore');

  // Someone else's change shows within a poll.
  const ore = service.lager.items[1]?.id ?? '';
  service.lager = { ...applyOps(service.lager, [{ op: 'count', id: ore, by: 4 }], 'Bram', service.now), version: 99 };
  await expect(materials.getByRole('listitem').first()).toContainText('9', { timeout: POLLED });
  await expect(panel.getByText('Last changed by Bram')).toBeVisible();

  // Without a connection the last copy stays, and so do the buttons (e2e/bad-line.spec.ts has the rest).
  service.offline = true;
  await expect(panel.getByText('Bad connection', { exact: true })).toBeVisible({ timeout: POLLED });
  await expect(panel.getByRole('button', { name: '+ Add' })).toBeEnabled();
  service.offline = false;
  await expect(panel.getByText('Bad connection', { exact: true })).toBeHidden({ timeout: POLLED });

  // A tap on a group's heading folds it, and this device remembers it; a search opens it while it finds something.
  const fold = materials.locator('button.fold');
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(materials.getByRole('listitem')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await line.getByRole('button', { name: 'Open the Lager' }).click();
  await expect(materials.locator('button.fold')).toHaveAttribute('aria-expanded', 'false');
  await expect(materials.getByRole('listitem')).toHaveCount(0);
  const search = panel.getByRole('searchbox', { name: 'Search the Lager …' });
  await search.fill('iron');
  await expect(materials.getByRole('listitem')).toHaveCount(1);
  // The clear button empties the search and leaves the typing place in it.
  await panel.getByRole('button', { name: 'Clear the search' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(panel.getByRole('button', { name: 'Clear the search' })).toBeHidden();
  await expect(materials.getByRole('listitem')).toHaveCount(0);
  // A rarity, set in the item window, shows as a tag after the name.
  const magic = panel.getByRole('region', { name: 'Magic items' });
  await magic.getByRole('button', { name: /^Goggles of Night/ }).click();
  const itemWindow = page.getByRole('dialog', { name: 'Goggles of Night' });
  // The window grows when MPMB's entry for the item comes; a click just then would miss.
  await expect(itemWindow.getByRole('button', { name: 'Fill in from MPMB’s list' })).toBeVisible();
  await itemWindow.getByRole('combobox', { name: 'Rarity' }).selectOption({ label: 'Rare' });
  await itemWindow.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => service.lager.items.find((item) => item.name === 'Goggles of Night')?.rarity).toBe('rare');
  await expect(magic.locator('em.rarity')).toHaveText('Rare');
  // The Filter picks among the magic items only: it opens their folded group and hides the materials, whose
  // folding is back as it was once the filter is off. Choices add up inside a section and narrow across them.
  await magic.locator('button.fold').click();
  await expect(magic.getByRole('listitem')).toHaveCount(0);
  const filterButton = panel.getByRole('button', { name: /^Filter/ });
  await filterButton.click();
  await expect(filterButton).toHaveAttribute('aria-expanded', 'true');
  const choices = panel.locator('#lager-filter');
  const choice = (name: string | RegExp) => choices.getByRole('button').filter({ hasText: name });
  await choice('Carried').click();
  await expect(magic.getByRole('listitem')).toHaveCount(1);
  await expect(materials).toBeHidden();
  await choice('Uncommon').click();
  await expect(magic.getByRole('listitem')).toHaveCount(0);
  await expect(choices.getByRole('status')).toHaveText('Items shown: 0');
  // "Rare", not "Very rare".
  await choice(/^Rare/).click();
  await expect(magic.getByRole('listitem')).toHaveCount(1);
  // Folded away, the choices that are on stay as chips, each one a way out.
  await choices.getByRole('button', { name: 'Done' }).click();
  await expect(choices).toBeHidden();
  await expect(filterButton).toBeFocused();
  await expect(filterButton).toHaveAccessibleName('Filter 3 on');
  await panel.getByRole('button', { name: 'Take Carried out of the filter' }).click();
  await expect(filterButton).toHaveAccessibleName('Filter 2 on');
  await expect(filterButton).toBeFocused();
  await panel.getByRole('button', { name: 'Clear filters' }).click();
  await expect(filterButton).toHaveAccessibleName('Filter');
  await expect(magic.getByRole('listitem')).toHaveCount(0);
  await expect(materials.locator('button.fold')).toHaveAttribute('aria-expanded', 'false');
  await magic.locator('button.fold').click();
  await materials.locator('button.fold').click();
  await expect(materials.getByRole('listitem')).toHaveCount(2);

  // A copy of the whole list, in the file "Import a list" reads.
  const saving = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save a copy' }).click();
  const copy = await saving;
  expect(copy.suggestedFilename()).toMatch(/^mpmb-web-lager-\d{4}-\d\d-\d\d\.json$/);
  const saved = JSON.parse(readFileSync((await copy.path()) as string, 'utf8')) as LagerFile;
  expect(saved.groups.map((group) => [group.name, group.items.map((item) => item.name)])).toEqual([
    ['Magic items', ['Goggles of Night']],
    ['Materials', ['Iron Ore', 'Silver Ore']],
  ]);
  expect(saved.groups[0]?.items[0]?.rarity).toBe('rare');

  // Materials first, for everyone: the group's window moves it up the list (not without a connection).
  await panel.getByRole('button', { name: 'Change the group Materials' }).click();
  const groupWindow = page.getByRole('dialog', { name: 'Materials' });
  const moveUp = groupWindow.getByRole('button', { name: '↑ Move up' });
  const moveDown = groupWindow.getByRole('button', { name: '↓ Move down' });
  await expect(moveDown).toBeDisabled();
  await moveUp.click();
  await expect(moveUp).toBeDisabled();
  // At the top the focus goes to the way back down, not to the page behind the window.
  await expect(moveDown).toBeFocused();
  await groupWindow.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(panel.locator('section.group').first()).toHaveAccessibleName('Materials');
  await expect.poll(() => service.lager.groups.map((group) => group.name)).toEqual(['Materials', 'Magic items']);

  // On a phone: a bottom sheet whose boxes are big enough not to zoom.
  await page.setViewportSize(PHONE);
  await panel.getByRole('button', { name: '+ Add' }).click();
  expect(await page.evaluate(SMALL_FIELDS)).toEqual([]);
  await page.getByRole('dialog', { name: 'Add to the Lager' }).getByRole('button', { name: 'Cancel' }).click();
  await panel.getByRole('button', { name: /^Goggles of Night/ }).click();
  // Opened to read its text: Save has the focus, not the text box (no keyboard over the text on a tablet).
  await expect(
    page.getByRole('dialog', { name: 'Goggles of Night' }).getByRole('button', { name: 'Save' }),
  ).toBeFocused();
  expect(await page.evaluate(SMALL_FIELDS)).toEqual([]);

  expect(errors).toEqual([]);
  await context.close();
});

test("the Lager's panel is loaded when it opens, and a load that fails says so", async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  // The service worker would answer in place of the network.
  const context = await browser.newContext({ storageState: NO_GUIDE, serviceWorkers: 'block' });
  await routeSync(context, service);
  const page = await context.newPage();
  const script = /\/assets\/LagerPanel-[^/]*\.js$/;
  let asked = 0;
  await page.route(script, async (route) => {
    asked += 1;
    await route.abort();
  });
  await connect(page, 'Laptop');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  let line = await openInventory(page);
  expect(asked).toBe(0);
  await line.getByRole('button', { name: 'Open the Lager' }).click();
  await expect(line.getByRole('alert')).toContainText('Something went wrong on this page');
  await expect(page.getByRole('dialog', { name: 'Lager' })).toHaveCount(0);

  await page.unroute(script);
  await line.getByRole('button', { name: 'Reload' }).click();
  await expect(line).toHaveCount(0);
  line = await openInventory(page, STARTUP);
  await line.getByRole('button', { name: 'Open the Lager' }).click();
  await expect(page.getByRole('dialog', { name: 'Lager' }).getByText('The Lager is empty.')).toBeVisible();
  await context.close();
});
