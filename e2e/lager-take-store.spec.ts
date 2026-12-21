// Take and Store between a character's sheet and the Lager, in a real browser on the stand-in sync service
// (test/fake-sync.ts): Take puts a stored magic item into the sheet's magic items and lists it with the character;
// Store puts it back; the Store window takes several of the sheet's items at once. Made-up names only.
import { expect, test } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;

test('Take and Store: a magic item between the sheet and the Lager', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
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
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await page.getByRole('region', { name: 'Lager' }).getByRole('button', { name: 'Open the Lager' }).click();
  const panel = page.getByRole('dialog', { name: 'Lager' });

  await panel.getByRole('button', { name: '+ Add' }).click();
  const add = page.getByRole('dialog', { name: 'Add to the Lager' });
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Cloak of Protection');
  await add.getByRole('textbox', { name: 'The new group’s name' }).fill('Magic items');
  await add.getByRole('button', { name: 'Add to the Lager' }).click();
  await expect(add).toBeHidden();

  // Take: into the sheet's magic items, and the Lager lists it with Eskil.
  const magic = panel.getByRole('region', { name: 'Magic items' });
  await magic.getByRole('button', { name: /^Cloak of Protection/ }).click();
  let item = page.getByRole('dialog', { name: 'Cloak of Protection' });
  await expect(item).toContainText('In the Lager');
  await item.getByRole('button', { name: 'Take into Eskil’s sheet' }).click();
  await expect(item).toBeHidden();
  await expect(panel.getByRole('button', { name: 'Where is Cloak of Protection?' })).toHaveText('Eskil');
  const magicCard = page.locator('section.panel').filter({ has: page.locator('#magic-title') });
  await expect(magicCard).toContainText('Cloak of Protection');

  // Store, from the item: out of the sheet and back into the Lager.
  await magic.getByRole('button', { name: /^Cloak of Protection/ }).click();
  item = page.getByRole('dialog', { name: 'Cloak of Protection' });
  await expect(item).toContainText('With Eskil');
  await item.getByRole('button', { name: 'Store in the Lager' }).click();
  await expect(panel.getByRole('button', { name: 'Where is Cloak of Protection?' })).toHaveText('Lager');
  await expect(magicCard).not.toContainText('Cloak of Protection');
  expect(service.lager.items.map((entry) => [entry.name, entry.place])).toEqual([['Cloak of Protection', 'Lager']]);

  // Take again, then the Store window: the magic item goes back, the sheet's gear joins as a new group.
  await magic.getByRole('button', { name: /^Cloak of Protection/ }).click();
  await page
    .getByRole('dialog', { name: 'Cloak of Protection' })
    .getByRole('button', { name: /^Take into/ })
    .click();
  await expect(magicCard).toContainText('Cloak of Protection');
  await panel.getByRole('button', { name: 'Store from the sheet' }).click();
  const storeWindow = page.getByRole('dialog', { name: 'Store from Eskil’s sheet' });
  const cloak = storeWindow.getByRole('checkbox', { name: /Cloak of Protection/ });
  await expect(storeWindow.locator('label').filter({ hasText: 'Cloak of Protection' })).toContainText(
    'back to the Lager',
  );
  await cloak.check();
  await storeWindow.getByRole('button', { name: 'Store 1 in the Lager' }).click();
  await expect(storeWindow).toBeHidden();
  await expect(panel.getByRole('button', { name: 'Where is Cloak of Protection?' })).toHaveText('Lager');
  await expect(magicCard).not.toContainText('Cloak of Protection');
  await context.close();
});
