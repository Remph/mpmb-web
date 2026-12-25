// A window's late part (an item's text from MPMB's list) makes it taller and moves its buttons. When that happens in the
// middle of a tap, the finger lifts beside the button it went down on: the tap counts all the same.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { applyOps } from '../src/lager/lager.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { CODE, connect, routeSync } from './fake-service.ts';
import { READING, device, fightWithLoot, table } from './hand-out-table.ts';
import { holdableAnswers } from './hold-answers.ts';
import { openInventory } from './inventory.ts';
import { NO_GUIDE } from './no-guide.ts';

const STARTUP = 120_000;
const GROUP = 'aaaaaaaa-0000-4000-8000-000000000001';
const BAG = 'aaaaaaaa-0000-4000-8000-000000000002';

/** A browser sends a finger's click to what lies under it in the end, a mouse's to what holds both places. */
const WAYS = [
  ['mouse', false],
  ['finger', true],
] as const;
const NO_FINGER = 'only Chrome lets a test hold a finger down';

/** Presses the button, lets the late part come (`grow`), checks that the button moved off, and lets go. */
async function pressWhile(page: Page, button: Locator, grow: () => Promise<void>, touch: boolean): Promise<void> {
  const before = (await button.boundingBox())!;
  const at = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
  const finger = touch ? await page.context().newCDPSession(page) : null;
  if (finger) await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  else {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
  }
  await grow();
  // Otherwise the test shows nothing.
  await expect.poll(async () => (await button.boundingBox())!.y).toBeGreaterThan(at.y);
  if (finger) await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await page.mouse.up();
}

for (const [by, touch] of WAYS) {
  test(`“Hand out” counts though the item’s text comes in the middle of the tap (${by})`, async ({
    browser,
    browserName,
  }) => {
    test.skip(touch && browserName !== 'chromium', NO_FINGER);
    const service = table();
    const mara = await device(browser, service, 'Mara', touch);
    const answers = await holdableAnswers(mara);
    await fightWithLoot(mara, 'Cloak of Protection');
    const loot = mara.getByRole('region', { name: 'Loot pile' });
    const handOut = loot.getByRole('button', { name: 'Hand out' });
    // The fight is on screen, so the reload stays there. Afresh, the list of items isn't read yet.
    await expect(handOut).toBeVisible();
    await mara.reload();
    await handOut.click();
    await expect(async () => answers.hold()).toPass();
    const window = mara.getByRole('dialog', { name: 'Loot pile Hand out Cloak of Protection' });
    await expect(window.getByRole('radio', { name: 'Bram' })).toBeVisible();
    await pressWhile(
      mara,
      window.getByRole('button', { name: 'Hand out', exact: true }),
      async () => {
        await answers.letThrough();
        await expect(window.getByRole('region', { name: 'What it does' })).toBeVisible({ timeout: READING });
      },
      touch,
    );
    await expect(window).toBeHidden();
    await expect(loot).toContainText('Handed out · 0 of 2 answered');
    expect(service.offers.offers).toHaveLength(1);
  });

  test(`“Save” in a Lager item’s window counts though MPMB’s offer comes in the middle of the tap (${by})`, async ({
    browser,
    browserName,
  }) => {
    test.skip(touch && browserName !== 'chromium', NO_FINGER);
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    const context = await browser.newContext({ hasTouch: touch, storageState: NO_GUIDE });
    await routeSync(context, service);
    const page = await context.newPage();
    const answers = await holdableAnswers(page);
    service.lager = {
      ...applyOps(
        service.lager,
        [
          { op: 'addGroup', id: GROUP, name: 'Magic items', kind: 'place' },
          { op: 'add', id: BAG, group: GROUP, name: 'Bag of Holding', count: 1, place: '', note: '' },
        ],
        'Bram',
        service.now,
      ),
      version: 2,
    };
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
    const bag = page.getByRole('dialog', { name: 'Lager' }).locator('button.name', { hasText: 'Bag of Holding' });
    await expect(bag).toBeVisible();
    await answers.hold();
    await bag.click();
    const window = page.getByRole('dialog', { name: 'Bag of Holding' });
    await window.getByRole('textbox', { name: 'Note or item text' }).fill('Found in a chest.');
    await pressWhile(
      page,
      window.getByRole('button', { name: 'Save' }),
      async () => {
        await answers.letThrough();
        await expect(window.getByText('MPMB knows “Bag of Holding”')).toBeVisible({ timeout: READING });
      },
      touch,
    );
    await expect(window).toBeHidden();
    await expect.poll(() => service.lager.items.find((item) => item.id === BAG)?.note).toBe('Found in a chest.');
  });
}
