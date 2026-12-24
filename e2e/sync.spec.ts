// Sync between two devices in a real browser: two browser contexts, each with its own storage, as
// a laptop and an iPad of the same player, on a stand-in for the sync service (test/fake-sync.ts) that Playwright
// answers in place of https://sync.remph.de. The real service's own tests are in server/sync.test.ts, the app
// against it in test/sync-real.test.ts.
import { expect, test } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** A change goes out within the sync's pace (5 s) plus a moment. */
const SYNCED = 20_000;

test('a character made on the laptop shows on the iPad, read only while open there, then taken over', async ({
  browser,
}) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  const laptopContext = await browser.newContext({ storageState: NO_GUIDE });
  const ipadContext = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(laptopContext, service);
  await routeSync(ipadContext, service);
  const laptop = await laptopContext.newPage();
  const ipad = await ipadContext.newPage();
  const errors: string[] = [];
  laptop.on('pageerror', (error) => errors.push(`laptop: ${error.message}`));
  ipad.on('pageerror', (error) => errors.push(`ipad: ${error.message}`));
  await Promise.all(
    [laptop, ipad].map((page) => {
      const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
      return page.addLocatorHandler(changesAlert, async () => {
        await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
      });
    }),
  );

  // The laptop: the code, a new character, a note; the top bar says Synced once it went out.
  await connect(laptop, 'Laptop');
  await expect(laptop.getByRole('heading', { name: 'Synced', exact: true })).toBeVisible();
  await laptop.getByRole('button', { name: 'New character' }).click();
  await laptop
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await laptop.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  await laptop.getByRole('tab', { name: 'Notes' }).click();
  const laptopNotes = laptop.getByRole('textbox', { name: 'Notes', exact: true });
  await laptopNotes.fill('From the laptop');
  await laptopNotes.blur();
  await expect(laptop.getByText('✓ Synced', { exact: true })).toBeVisible({ timeout: SYNCED });

  // The iPad: the code brings the character; open on the laptop, it asks, and Read only shows the laptop's note.
  await connect(ipad, 'iPad');
  const card = ipad.locator('.characters .slab').first();
  await expect(card).toContainText('open on Laptop');
  await card.locator('a.card').click();
  const asked = ipad.getByRole('dialog', { name: 'Open on Laptop' });
  await asked.getByRole('button', { name: 'Read only' }).click();
  /**
   * The line under the top bar, whatever the time: "Open on Laptop since 18:42: read only here." matches,
   * "Open on iPad since 18:42: read only here." doesn't.
   * Try it: https://regex101.com/?regex=%5EOpen%20on%20Laptop%20since%20.*%3A%20read%20only%20here%5C.%24&testString=Open%20on%20Laptop%20since%2018%3A42%3A%20read%20only%20here.
   */
  const readOnlyLine = /^Open on Laptop since .*: read only here\.$/;
  await expect(ipad.getByText(readOnlyLine)).toBeVisible({ timeout: STARTUP });
  await expect(ipad.getByText('Read only', { exact: true })).toBeVisible();
  await ipad.getByRole('tab', { name: 'Notes' }).click();
  // Notes with text show as read text; read only, Edit stays off.
  const ipadEdit = ipad.getByRole('button', { name: 'Edit', exact: true });
  await expect(ipad.getByRole('tabpanel').getByText('From the laptop')).toBeVisible();
  await expect(ipadEdit).toBeDisabled();

  // Take over: the iPad changes it, and the laptop, back on its list, finds it open on the iPad.
  await ipad.getByRole('button', { name: 'Take over' }).click();
  await ipad.getByRole('tab', { name: 'Notes' }).click({ timeout: STARTUP });
  await expect(ipadEdit).toBeEnabled({ timeout: STARTUP });
  await ipadEdit.click();
  const ipadNotes = ipad.getByRole('textbox', { name: 'Notes', exact: true });
  await ipadNotes.fill('From the iPad');
  await ipadNotes.blur();
  await expect(ipad.getByText('✓ Synced', { exact: true })).toBeVisible({ timeout: SYNCED });

  await laptop.getByRole('link', { name: '← Characters' }).click();
  await laptop.locator('.characters a.card').first().click();
  await laptop.getByRole('dialog', { name: 'Open on iPad' }).getByRole('button', { name: 'Read only' }).click();
  await laptop.getByRole('tab', { name: 'Notes' }).click({ timeout: STARTUP });
  await expect(laptop.getByRole('tabpanel').getByText('From the iPad')).toBeVisible({ timeout: STARTUP });
  expect(errors).toEqual([]);
  await laptopContext.close();
  await ipadContext.close();
});

test('with auto sync off, a change stays on this device until Sync now sends it', async ({ browser }) => {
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
  const puts = (): number => service.log.filter((line) => line.startsWith('PUT')).length;

  await connect(page, 'PC');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });
  await expect(page.getByText('✓ Synced', { exact: true })).toBeVisible({ timeout: SYNCED });

  // The switch (in the devices window) off; a try-out on the sheet says it is saved on this device only, and nothing goes out.
  await page.getByRole('link', { name: '← Characters' }).click();
  const devices = page.getByRole('dialog', { name: 'Your devices' });
  const auto = devices.getByRole('switch', { name: 'Sync automatically' });
  await page.getByRole('button', { name: 'Devices' }).click();
  await auto.click();
  await expect(auto).toHaveAttribute('aria-checked', 'false');
  await devices.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Syncs when you say so' })).toBeVisible();
  const sent = puts();
  await page.locator('.characters a.card').first().click();
  await page.getByRole('tab', { name: 'Notes' }).click({ timeout: STARTUP });
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.fill('A try-out');
  await notes.blur();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible({ timeout: SYNCED });
  await page.getByRole('link', { name: '← Characters' }).click();
  await expect(page.locator('.characters .slab').first()).toContainText('only on this device so far');
  await expect(page.getByText(/^1 character changed here/)).toBeVisible();

  // Sync now, keeping it here: still nothing out. Then sending it.
  const syncNow = page.getByRole('button', { name: 'Sync now' });
  const window = page.getByRole('dialog', { name: 'Sync now' });
  await syncNow.click();
  await window.getByRole('combobox').selectOption('keep');
  await window.getByRole('button', { name: 'Sync now' }).click();
  await expect(window).toBeHidden();
  await expect(page.getByText(/^1 character changed here\. Last sync/)).toBeVisible();
  expect(puts()).toBe(sent);
  await syncNow.click();
  await window.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('.characters .slab').first()).toContainText(', synced');
  expect(puts()).toBe(sent + 1);

  // Back on: nothing waits, so no question; it syncs by itself again.
  await page.getByRole('button', { name: 'Devices' }).click();
  await auto.click();
  await expect(auto).toHaveAttribute('aria-checked', 'true');
  await devices.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Synced', exact: true })).toBeVisible({ timeout: SYNCED });
  await expect(syncNow).toBeHidden();
  expect(errors).toEqual([]);
  await context.close();
});

test('another device is forgotten only after a question', async ({ browser }) => {
  const service = new FakeSync();
  service.addPlayer('Anna', CODE);
  const phone = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(phone, service);
  await connect(await phone.newPage(), 'Phone');
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  await connect(page, 'Laptop');

  await page.getByRole('button', { name: 'Devices' }).click();
  const devices = page.getByRole('dialog', { name: 'Your devices' });
  const question = devices.getByRole('alertdialog');
  await devices.getByRole('button', { name: 'Forget Phone' }).click();
  await expect(question).toContainText('Forget Phone?');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  await expect(devices.getByRole('listitem')).toHaveCount(2);

  await devices.getByRole('button', { name: 'Forget Phone' }).click();
  await question.getByRole('button', { name: 'Forget', exact: true }).click();
  await expect(devices.getByRole('listitem')).toHaveCount(1);
  await expect(devices.getByRole('listitem')).toContainText('Laptop');
  await phone.close();
  await context.close();
});
