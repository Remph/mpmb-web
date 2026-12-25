/* eslint-disable ts-patterns/no-magic-numbers -- sizes are the test data */
// Filling a Lager item from MPMB's magic item list, on the stand-in sync service (test/fake-sync.ts): choosing
// one in the add window (name, rarity, text; a version), and "Fill in" in an item's own window. SRD items only.
import { expect, test, type Page } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { applyOps } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';
import { openInventory } from './inventory.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** Reading MPMB's list waits for the sheet's work before it. */
const READ = 30_000;
const GROUP = 'aaaaaaaa-0000-4000-8000-000000000001';
const BAG = 'aaaaaaaa-0000-4000-8000-000000000002';
const EYES = 'aaaaaaaa-0000-4000-8000-000000000003';
const BLADE = 'aaaaaaaa-0000-4000-8000-000000000004';
const AMULET = 'aaaaaaaa-0000-4000-8000-000000000005';

/** A new character's Inventory tab, with the Lager open. */
async function openLager(page: Page) {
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
  await (await openInventory(page)).getByRole('button', { name: 'Open the Lager' }).click();
  return page.getByRole('dialog', { name: 'Lager' });
}

test('choosing a magic item from MPMB’s list fills in the add window; an item fills in from its window', async ({
  browser,
}) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  service.lager = {
    ...applyOps(
      service.lager,
      [
        { op: 'addGroup', id: GROUP, name: 'Magic items', kind: 'place' },
        { op: 'add', id: BAG, group: GROUP, name: 'Bag of Holding', count: 1, place: '', note: 'Found in a chest.' },
        { op: 'add', id: EYES, group: GROUP, name: 'Eyes of Eagle', count: 1, place: '', note: '' },
        { op: 'add', id: BLADE, group: GROUP, name: 'Sun Blade (heirloom)', count: 1, place: '', note: '' },
        { op: 'add', id: AMULET, group: GROUP, name: 'Amulett of Health', count: 1, place: '', note: '' },
      ],
      'Bram',
      service.now,
    ),
    version: 2,
  };
  const panel = await openLager(page);
  const magic = panel.getByRole('region', { name: 'Magic items' });
  await expect(magic.locator('button.name', { hasText: 'Bag of Holding' })).toBeVisible();

  // Add: the picker, then name, rarity and MPMB's text filled in.
  await panel.getByRole('button', { name: '+ Add' }).click();
  const add = page.getByRole('dialog', { name: 'Add to the Lager' });
  await add.getByRole('button', { name: 'Choose from MPMB’s list …' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a magic item' });
  await picker.getByRole('searchbox').fill('cloak of prot', { timeout: READ });
  await picker.getByRole('button', { name: 'Cloak of Protection' }).click();
  await expect(picker).toBeHidden();
  await expect(add.getByText('From MPMB’s list: Cloak of Protection.')).toBeVisible({ timeout: READ });
  const another = add.getByRole('button', { name: 'Choose another' });
  await expect(another).toBeFocused();
  await expect(add.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Cloak of Protection');
  await expect(add.getByRole('combobox', { name: 'Rarity' })).toHaveValue('uncommon');
  const note = add.getByRole('textbox', { name: 'Note or item text' });
  await expect
    .poll(() => note.inputValue())
    .toContain('Wondrous Item, uncommon (requires attunement)\n\nYou gain a +1 bonus');
  await expect(add.getByRole('combobox', { name: 'Version' })).toBeHidden();

  // An item with versions: the Version select sets name and rarity.
  await another.click();
  await picker.getByRole('searchbox').fill('armor, +1', { timeout: READ });
  await picker.getByRole('button', { name: 'Armor, +1, +2, or +3' }).click();
  const version = add.getByRole('combobox', { name: 'Version' });
  await expect(version).toHaveValue('', { timeout: READ });
  await version.selectOption({ label: '+2 Armor (Very Rare)' });
  await expect(add.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Armor +2');
  await expect(add.getByRole('combobox', { name: 'Rarity' })).toHaveValue('very rare');

  // Escape in the picker closes only the picker.
  await another.click();
  await expect(picker.getByRole('searchbox')).toBeVisible({ timeout: READ });
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(add).toBeVisible();

  // Back to the cloak, and into the Lager with its tag.
  await another.click();
  await picker.getByRole('searchbox').fill('cloak of prot', { timeout: READ });
  await picker.getByRole('button', { name: 'Cloak of Protection' }).click();
  await expect(add.getByRole('combobox', { name: 'Rarity' })).toHaveValue('uncommon', { timeout: READ });
  await add.getByRole('button', { name: 'Add to the Lager' }).click();
  await expect(add).toBeHidden();
  const cloak = magic.getByRole('listitem').filter({ hasText: 'Cloak of Protection' });
  await expect(cloak.locator('em.rarity')).toHaveText('Uncommon');
  await expect
    .poll(() => service.lager.items.find((item) => item.name === 'Cloak of Protection')?.note)
    .toContain('You gain a +1 bonus to Armor Class and saving throws');

  // An item MPMB knows, without rarity or text: "Fill in" adds both, after the player's own note.
  await magic.locator('button.name', { hasText: 'Bag of Holding' }).click();
  const itemWindow = page.getByRole('dialog', { name: 'Bag of Holding' });
  await expect(itemWindow.getByText('MPMB knows “Bag of Holding”: Uncommon, with its text.')).toBeVisible({
    timeout: READ,
  });
  await itemWindow.getByRole('button', { name: 'Fill in from MPMB’s list' }).click();
  const itemNote = itemWindow.getByRole('textbox', { name: 'Note or item text' });
  await expect(itemNote).toBeFocused();
  await expect
    .poll(() => itemNote.inputValue())
    .toContain('Found in a chest.\n\nWondrous Item, uncommon\n\nThis bag has an interior space');
  await expect(itemWindow.getByRole('combobox', { name: 'Rarity' })).toHaveValue('uncommon');
  await expect(itemWindow.getByRole('button', { name: 'Fill in from MPMB’s list' })).toBeHidden();
  await itemWindow.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => service.lager.items.find((item) => item.id === BAG)?.rarity).toBe('uncommon');
  expect(service.lager.items.find((item) => item.id === BAG)?.note).toContain('Placing a Bag of Holding inside');

  // Filled in, the window offers nothing more.
  await magic.locator('button.name', { hasText: 'Bag of Holding' }).click();
  await expect(itemWindow.getByRole('button', { name: 'Save' })).toBeFocused();
  await expect(itemWindow.getByRole('button', { name: 'Fill in from MPMB’s list' })).toBeHidden();
  await itemWindow.getByRole('button', { name: 'Close' }).click();

  // A name that isn't quite MPMB's: the window says which item it means, and "Fill in" corrects the name.
  await magic.locator('button.name', { hasText: 'Eyes of Eagle' }).click();
  const eyes = page.getByRole('dialog', { name: 'Eyes of Eagle' });
  const similar = 'Similar in MPMB’s list: “Eyes of the Eagle”, Uncommon, with its text.';
  await expect(eyes.getByText(`${similar} Filling in corrects the name too.`)).toBeVisible({ timeout: READ });
  await eyes.getByRole('button', { name: 'Fill in from MPMB’s list' }).click();
  await expect(eyes.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Eyes of the Eagle');
  await eyes.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(() => service.lager.items.find((item) => item.id === EYES))
    .toMatchObject({ name: 'Eyes of the Eagle', rarity: 'uncommon' });

  // A name that says more than MPMB's stays as the player wrote it.
  await magic.locator('button.name', { hasText: 'Sun Blade (heirloom)' }).click();
  const blade = page.getByRole('dialog', { name: 'Sun Blade (heirloom)' });
  await expect(blade.getByText('Similar in MPMB’s list: “Sun Blade”, Rare, with its text.')).toBeVisible({
    timeout: READ,
  });
  await expect(blade.getByText('corrects the name')).toBeHidden();
  await blade.getByRole('button', { name: 'Fill in from MPMB’s list' }).click();
  await expect(blade.getByRole('combobox', { name: 'Rarity' })).toHaveValue('rare');
  await expect(blade.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Sun Blade (heirloom)');
  await blade.getByRole('button', { name: 'Close' }).click();

  // Someone gives the item another name while its window is open: "Fill in" leaves that name alone.
  await magic.locator('button.name', { hasText: 'Amulett of Health' }).click();
  await expect(page.getByRole('dialog', { name: 'Amulett of Health' }).getByText('corrects the name')).toBeVisible({
    timeout: READ,
  });
  service.lager = {
    ...applyOps(service.lager, [{ op: 'set', id: AMULET, name: 'Grandma’s amulet' }], 'Bram', service.now),
    version: service.lager.version + 1,
  };
  const amulet = page.getByRole('dialog', { name: 'Grandma’s amulet' });
  await expect(amulet).toBeVisible({ timeout: READ });
  await expect(amulet.getByText('corrects the name')).toBeHidden();
  await amulet.getByRole('button', { name: 'Fill in from MPMB’s list' }).click();
  await amulet.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(() => service.lager.items.find((item) => item.id === AMULET))
    .toMatchObject({ name: 'Grandma’s amulet', rarity: 'rare' });
  expect(errors).toEqual([]);
});
