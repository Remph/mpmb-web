// Campaigns in a real browser, on the stand-in sync service (test/fake-sync.ts): an invite link opened on a new
// device (the window names the player and campaign, joining shows the code once, and the link works only once), links
// that changed on the way, a character's Campaign setting in the Sheet menu, and the Lager of the campaign chosen.
// Made-up names only.
import { expect, test } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { routeSync } from './fake-service.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
const INVITE = 'k7Qm2x-V_9';

/** Anna plays in Ashfall (Mara leads it) and The Salt Road; her invite link is open. */
function table(): { service: FakeSync; ashfall: number; road: number } {
  const service = new FakeSync();
  service.addPlayer('Anna', 'orbit-hazard-melt-ripple');
  service.addPlayer('Mara', 'cedar-falcon-moss-tide');
  const ashfall = service.addCampaign('Ashfall', 'Mara', ['Anna']);
  const road = service.addCampaign('The Salt Road', null, ['Anna']);
  service.addInvite('Anna', INVITE);
  return { service, ashfall, road };
}

test('an invite link: says what it is for, makes the code on this device, and works once', async ({ browser }) => {
  const { service } = table();
  service.campaigns.splice(1);
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  await page.goto(`./#/join/${INVITE}`);

  const join = page.getByRole('dialog', { name: 'Join Ashfall' });
  await expect(join).toContainText('Invite for Anna');
  await expect(join).toContainText('Game master Mara · Thursday group');
  await expect(join).toContainText(/runs out on/);
  // The token leaves the address bar at once, so a reload or a shared screen doesn't show it.
  expect(page.url()).not.toContain(INVITE);
  await join.getByRole('textbox').fill('Anna’s laptop');
  await join.getByRole('button', { name: 'Join' }).click();

  const code = page.getByRole('dialog', { name: 'Your sync code' });
  await expect(code).toContainText('Joined as Anna');
  await expect(code).toContainText('lantern-quill-ember-1');
  await code.getByRole('button', { name: 'Done' }).click();
  await expect(code).toBeHidden();
  expect(service.devices.map((d) => d.name)).toEqual(['Anna’s laptop']);

  // The same link on another device: used up, it says so before anyone types.
  const other = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(other, service);
  const phone = await other.newPage();
  await phone.goto(`./#/join/${INVITE}`);
  await expect(phone.getByRole('alert')).toHaveText('This link was used already or has run out. Ask for a new one.');
  await other.close();
  await context.close();
});

test('an invite link that picked something up on the way still opens its window, and joins', async ({ browser }) => {
  const { service } = table();
  service.campaigns.splice(1);
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  // The full stop of the sentence it stood in, and an invisible space: both end up in the address.
  await page.goto(`./#/join/${INVITE}.%E2%80%8B`);
  const join = page.getByRole('dialog', { name: 'Join Ashfall' });
  await expect(join).toContainText('Invite for Anna');
  expect(page.url()).not.toContain(INVITE);
  await join.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByRole('dialog', { name: 'Your sync code' })).toContainText('Joined as Anna');

  // Read more kindly, not let in more kindly: once used, the link is refused with the extra marks too.
  const other = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(other, service);
  const phone = await other.newPage();
  await phone.goto(`./#/join/${INVITE}.%E2%80%8B`);
  await expect(phone.getByRole('alert')).toHaveText('This link was used already or has run out. Ask for a new one.');
  await phone.getByRole('dialog').getByRole('button', { name: 'Join' }).click();
  await expect(phone.getByRole('alert')).toHaveText('This link was used already or has run out. Ask for a new one.');
  expect(service.devices).toHaveLength(1);
  await other.close();
  await context.close();
});

test('an invite link without its code says so, and the next link in the same tab counts', async ({ browser }) => {
  const { service } = table();
  service.campaigns.splice(1);
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  let asked = 0;
  page.on('request', (request) => {
    if (/\/(invite|join)$/.test(new URL(request.url()).pathname)) asked += 1;
  });
  await page.goto('./#/join/');
  const window = page.getByRole('dialog');
  await expect(window.getByRole('alert')).toHaveText(
    'This link is incomplete or was changed on the way. Copy the whole link again, or ask for a new one.',
  );
  await expect(window.getByRole('button', { name: 'Join' })).toHaveCount(0);
  await window.locator('.actions').getByRole('button', { name: 'Close' }).click();
  await expect(window).toBeHidden();
  expect(asked).toBe(0);

  // Pasted over the old address, a link only changes the part after the "#": the page isn't loaded again.
  await page.goto('./#/join/');
  await expect(window.getByRole('alert')).toContainText('incomplete');
  await page.goto('./#/join/used-before');
  await expect(window.getByRole('alert')).toHaveText('This link was used already or has run out. Ask for a new one.');
  await page.goto(`./#/join/${INVITE}`);
  await expect(page.getByRole('dialog', { name: 'Join Ashfall' })).toContainText('Invite for Anna');
  await expect(window.getByRole('alert')).toHaveCount(0);
  await context.close();
});

test('the window stays open while the device joins: its answer is the only time the code is shown', async ({
  browser,
}) => {
  const { service } = table();
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  // The service has the request; its answer takes until `answered`.
  let answered = () => {};
  const slow = new Promise<void>((resolve) => (answered = resolve));
  await page.route('**/join', async (route) => {
    await slow;
    await route.fallback();
  });
  await page.goto(`./#/join/${INVITE}`);
  const join = page.getByRole('dialog', { name: 'Join', exact: false });
  await join.getByRole('button', { name: 'Join' }).click();
  await expect(join.getByRole('button', { name: 'Not now' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await join.getByRole('button', { name: 'Close' }).click();
  await expect(join).toBeVisible();
  answered();
  await expect(page.getByRole('dialog', { name: 'Your sync code' })).toContainText('lantern-quill-ember-1');
  await context.close();
});

test('another link pasted while the device joins: the code still shows, and a refusal stays with its own link', async ({
  browser,
}) => {
  const { service } = table();
  service.campaigns.splice(1);
  for (const refused of [true, false]) {
    const context = await browser.newContext({ storageState: NO_GUIDE });
    await routeSync(context, service);
    const page = await context.newPage();
    let answered = () => {};
    const slow = new Promise<void>((resolve) => (answered = resolve));
    await page.route('**/join', async (route) => {
      await slow;
      await route.fallback();
    });
    await page.goto(`./#/join/${refused ? 'used-before' : INVITE}`);
    const window = page.getByRole('dialog');
    await window.getByRole('button', { name: 'Join' }).click();
    await expect(window.getByRole('button', { name: 'Joining …' })).toBeDisabled();
    // The link without its code waits its turn: this window can't be closed yet, so it doesn't offer to.
    await page.goto('./#/join/');
    await expect(page).toHaveURL(/#\/$/);
    await expect(window.getByRole('button', { name: 'Joining …' })).toBeDisabled();
    if (refused) {
      await page.goto(`./#/join/${INVITE}`);
      await expect(page.getByRole('dialog', { name: 'Join Ashfall' })).toContainText('Invite for Anna');
    }
    answered();
    if (refused) {
      await expect(window.getByRole('button', { name: 'Join' })).toBeEnabled();
      await expect(window.getByRole('alert')).toHaveCount(0);
    } else {
      await expect(page.getByRole('dialog', { name: 'Your sync code' })).toContainText('lantern-quill-ember-1');
    }
    await context.close();
  }
});

test('a link opened on a device that already syncs says so and signs nobody in', async ({ browser }) => {
  const { service } = table();
  service.addInvite('Mara', 'second-link');
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  await page.goto(`./#/join/${INVITE}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Join' }).click();
  await page.getByRole('dialog', { name: 'Your sync code' }).getByRole('button', { name: 'Done' }).click();

  await page.goto('./#/join/second-link');
  await expect(page.getByRole('dialog')).toContainText('This device already syncs as Anna.');
  expect(service.invites.has('second-link')).toBe(true);

  // A link without its code is told apart here too: forgetting the device first wouldn't make it work.
  await page.getByRole('dialog').locator('.actions').getByRole('button', { name: 'Close' }).click();
  await page.goto('./#/join/');
  await expect(page.getByRole('alert')).toContainText('This link is incomplete');
  await context.close();
});

test("a character's campaign: chosen in the Sheet menu, its Lager in the Inventory", async ({ browser }) => {
  const { service, ashfall, road } = table();
  const context = await browser.newContext({ storageState: NO_GUIDE });
  await routeSync(context, service);
  const page = await context.newPage();
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });
  await page.goto(`./#/join/${INVITE}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Join' }).click();
  await page.getByRole('dialog', { name: 'Your sync code' }).getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  // The campaigns are read when the menu and the window open, not over and over while they stay open.
  let asked = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/campaigns')) asked += 1;
  });

  // Unset, the Lager is the first campaign's, as the service picks it.
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  let menu = page.getByRole('dialog', { name: 'Sheet menu' });
  const row = menu.getByRole('button', { name: /^Campaign/ });
  await expect(row).toContainText('Not chosen: your first campaign');
  await row.click();
  let window = page.getByRole('dialog', { name: /^Campaign for / });
  await expect(window.getByRole('radio', { name: /Ashfall/ })).toBeChecked();
  await expect(window).toContainText('Game master Mara · Thursday group');
  await window.getByRole('radio', { name: /The Salt Road/ }).check();
  await page.waitForTimeout(1000);
  expect(asked).toBeLessThanOrEqual(3);
  await window.getByRole('button', { name: 'Save' }).click();
  await expect(window).toBeHidden();

  // A change to the sheet saves the character again (and syncs it), and the campaign stays.
  const synced = () => [...service.characters.values()].flatMap((list) => [...list.values()])[0];
  const campaignSynced = () => (synced()?.meta as { campaign?: unknown } | undefined)?.campaign;
  await expect.poll(campaignSynced).toBe(road);
  const version = synced()?.version ?? 0;
  await page.getByRole('tab', { name: 'Inventory' }).click();
  const gold = page.getByRole('textbox', { name: 'Gold gp' });
  await gold.fill('12');
  await gold.press('Tab');
  await expect.poll(() => synced()?.version ?? 0).toBeGreaterThan(version);
  expect(campaignSynced()).toBe(road);

  const line = page.getByRole('region', { name: 'Lager' });
  await line.getByRole('button', { name: 'Open the Lager' }).click();
  const panel = page.getByRole('dialog', { name: 'Lager' });
  await panel.getByRole('button', { name: '+ Add' }).click();
  const add = page.getByRole('dialog', { name: 'Add to the Lager' });
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Salt-crusted compass');
  await add.getByRole('textbox', { name: 'The new group’s name' }).fill('Finds');
  await add.getByRole('button', { name: 'Add to the Lager' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Synced' })).toHaveText(/Synced just now/);
  expect(service.lagerOf(road).items.map((item) => item.name)).toEqual(['Salt-crusted compass']);
  expect(service.lagerOf(ashfall).items).toEqual([]);
  await panel.getByRole('button', { name: 'Close', exact: true }).click();

  // None: no Lager at all, and the line says where to change it.
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  menu = page.getByRole('dialog', { name: 'Sheet menu' });
  await expect(menu.getByRole('button', { name: /^Campaign/ })).toContainText('The Salt Road');
  await menu.getByRole('button', { name: /^Campaign/ }).click();
  window = page.getByRole('dialog', { name: /^Campaign for / });
  await window.getByRole('radio', { name: /None/ }).check();
  await window.getByRole('button', { name: 'Save' }).click();
  await expect(line).toContainText('No campaign, so no Lager (Sheet menu, Campaign).');
  await expect(line.getByRole('button', { name: 'Open the Lager' })).toBeDisabled();
  await context.close();
});
