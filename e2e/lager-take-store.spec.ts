// Take and Store between a character's sheet and the Lager, in a real browser on the stand-in sync service
// (test/fake-sync.ts): Take puts a stored magic item into the sheet's magic items and lists it with the character;
// Store puts it back; the Store window takes several of the sheet's items at once. Made-up names only.
import { expect, test, type Browser } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { applyOps } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;

/** A new character named Eskil with the Lager open, on the service; `hold` runs before each change reaches it. */
async function openLager(browser: Browser, service: FakeSync, hold: () => Promise<void> = async () => undefined) {
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  // Page routes run before the context's.
  await page.route(/sync\.remph\.de\/lager/, async (route) => {
    if (route.request().method() === 'POST') await hold();
    await route.fallback();
  });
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
  return { context, page, panel };
}

test('Take and Store: a magic item between the sheet and the Lager', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  const { context, page, panel } = await openLager(browser, service);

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

test('Take follows MPMB: a picked version, a refused item, a late answer', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  const names = ['Potion of Healing', 'Cloak of Protection', 'Cloak of Protection', 'Bag of Holding', 'Odd Lantern'];
  service.lager = {
    ...applyOps(
      service.lager,
      [
        { op: 'addGroup', id: 'm', name: 'Magic items', kind: 'place' },
        ...names.map(
          (name, at) => ({ op: 'add', id: `i${at}`, group: 'm', name, count: 1, place: '', note: '' }) as const,
        ),
      ],
      'Anna',
      service.now,
    ),
    version: 2,
  };
  let hold = Promise.resolve();
  const { context, page, panel } = await openLager(browser, service, () => hold);
  const magicCard = page.locator('section.panel').filter({ has: page.locator('#magic-title') });
  const listed = () => service.lager.items.map((entry) => [entry.name, entry.place || 'Lager']);
  const openItem = (name: string, at = 0) => panel.locator('button.name', { hasText: name }).nth(at).click();
  const take = page.getByRole('button', { name: 'Take into Eskil’s sheet' });

  // MPMB asks which potion and names the row after it: the Lager takes the name over, so Store finds the row again.
  await openItem('Potion of Healing');
  await take.click();
  const which = page.getByRole('dialog', { name: /Potion of Healing Type/ });
  await which.getByRole('radio', { name: /Superior/ }).check();
  await which.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(magicCard).toContainText('Potion of Superior Healing');
  await expect.poll(() => listed()[0]).toEqual(['Potion of Superior Healing', 'Eskil']);
  await openItem('Potion of Superior Healing');
  await page.getByRole('button', { name: 'Store in the Lager' }).click();
  await expect(magicCard).not.toContainText('Potion');

  // MPMB refuses a second cloak: the Lager keeps it.
  await openItem('Cloak of Protection');
  await take.click();
  await expect(magicCard).toContainText('Cloak of Protection');
  await openItem('Cloak of Protection', 1);
  await take.click();
  await page
    .getByRole('dialog', { name: /Can only have one instance/ })
    .getByRole('button', { name: 'OK', exact: true })
    .click();
  await expect
    .poll(() => listed().slice(1, 3))
    .toEqual([
      ['Cloak of Protection', 'Eskil'],
      ['Cloak of Protection', 'Lager'],
    ]);

  // The service answers late: no second Take meanwhile (it would aim for the same row), and the item still
  // reaches the sheet after the player closed the Lager and went to another tab.
  let answer = (): void => undefined;
  hold = new Promise<void>((resolve) => (answer = resolve));
  await openItem('Bag of Holding');
  await take.click();
  await openItem('Odd Lantern');
  await expect(take).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.getByRole('tab', { name: 'Combat' }).click();
  await expect(magicCard).toBeHidden();
  answer();
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await expect(magicCard).toContainText('Bag of Holding');
  await context.close();
});
