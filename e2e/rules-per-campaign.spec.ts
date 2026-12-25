// House rules split by campaign, in a real browser on the stand-in sync service (test/fake-sync.ts): the switch in the
// Homebrew rules window, its tabs, and that a character plays by the rules of its campaign, also after a reload without
// a connection. Made-up names only.
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { FakeSync } from '../test/fake-sync.ts';
import { routeSync } from './fake-service.ts';
import { NO_GUIDE } from './no-guide.ts';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

const INVITE = 'k7Qm2x-V_9';
/** The longest names a phone has to fit. */
const LONG = 'Die Donaudampfschifffahrtsgesellschaft';

/** Anna plays in Ashfall and The Salt Road and joins with her link. */
async function joined(browser: Browser, lang = 'en', width = 1440): Promise<{ page: Page; service: FakeSync }> {
  const service = new FakeSync();
  service.addPlayer('Anna', 'orbit-hazard-melt-ripple');
  service.addPlayer('Mara', 'cedar-falcon-moss-tide');
  service.addCampaign('Ashfall', 'Mara', ['Anna']);
  service.addCampaign(lang === 'de' ? LONG : 'The Salt Road', null, ['Anna']);
  service.addInvite('Anna', INVITE);
  const context = await browser.newContext({ storageState: NO_GUIDE, viewport: { width, height: 800 } });
  await context.addInitScript((to) => localStorage.setItem('mpmb-web.lang', to), lang);
  await routeSync(context, service);
  const page = await context.newPage();
  await page.goto(`./#/join/${INVITE}`);
  await page.getByRole('dialog').locator('button.primary').click();
  await page.getByRole('dialog', { name: lang === 'de' ? 'Dein Sync-Code' : 'Your sync code' }).waitFor();
  await page.getByRole('dialog').locator('button.primary').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  return { page, service };
}

const ultCard = (page: Page) => page.getByRole('region', { name: 'Ult charges' });
const rules = (page: Page) => page.getByRole('dialog', { name: 'Homebrew rules' });
const split = (page: Page) => rules(page).getByRole('switch', { name: 'Separate rules for each campaign' });
const ult = (page: Page) => rules(page).getByRole('switch', { name: 'Ult charges' });
const tab = (page: Page, name: string) => rules(page).getByRole('button', { name, exact: true });

async function sheetMenu(page: Page) {
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  return page.getByRole('dialog', { name: 'Sheet menu' });
}

async function play(page: Page, campaign: string): Promise<void> {
  await (await sheetMenu(page)).getByRole('button', { name: /^Campaign/ }).click();
  const window = page.getByRole('dialog', { name: /^Campaign for / });
  await window.getByRole('radio', { name: new RegExp(campaign) }).check();
  await window.getByRole('button', { name: 'Save' }).click();
  await expect(window).toBeHidden();
}

test('each campaign has its own rules, and a character plays by those of its campaign', async ({ browser }) => {
  const { page, service } = await joined(browser);

  // On the start page: one set of rules, until the player splits them. Every campaign then starts with the same.
  await page.getByRole('button', { name: 'Homebrew rules' }).click();
  await ult(page).click();
  await expect(split(page)).toHaveAttribute('aria-checked', 'false');
  await split(page).click();
  for (const name of ['Ashfall', 'The Salt Road', 'No campaign']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(ult(page)).toHaveAttribute('aria-checked', 'true');
  }
  await tab(page, 'The Salt Road').click();
  await ult(page).click();
  await rules(page).getByRole('button', { name: 'Done', exact: true }).click();

  // No campaign chosen: the first one's rules, as with its Lager.
  const character = currentCharacter('wizard10-evoker');
  await openRestored(page, { name: 'Test Wizard', data: character });
  await expect(ultCard(page)).toBeVisible();
  await play(page, 'The Salt Road');
  await expect(ultCard(page)).toBeHidden();

  // The entry stands with this sheet's settings, says what counts here, and opens on this campaign's tab.
  const entry = (await sheetMenu(page))
    .getByRole('group', { name: 'Settings for this character' })
    .getByRole('button', { name: /^Homebrew rules/ });
  await expect(entry).toContainText('none on');
  await entry.click();
  await expect(tab(page, 'The Salt Road')).toHaveAttribute('aria-pressed', 'true');
  await expect(rules(page)).toContainText('These rules count for');
  const before = await tab(page, 'Ashfall').boundingBox();
  await tab(page, 'Ashfall').click();
  await expect(rules(page)).toContainText('These rules don’t count for');
  // The window keeps its height, so the tabs stay under the finger.
  expect(await tab(page, 'Ashfall').boundingBox()).toEqual(before);
  await rules(page).getByRole('button', { name: 'Done', exact: true }).click();

  // Without a connection the campaign's rules still count.
  service.offline = true;
  await page.reload();
  await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: 120_000 });
  await expect(ultCard(page)).toBeHidden();

  // Turned off, the rules for every character are back; turned on again, the campaign's are still there.
  await (await sheetMenu(page)).getByRole('button', { name: /^Homebrew rules/ }).click();
  await split(page).click();
  await expect(ult(page)).toHaveAttribute('aria-checked', 'true');
  await expect(tab(page, 'Ashfall')).toHaveCount(0);
  await split(page).click();
  await expect(ult(page)).toHaveAttribute('aria-checked', 'false');
  await page.context().close();
});

test('a second tab goes on with the rules changed in the first', async ({ browser }) => {
  const { page } = await joined(browser);
  const other = await page.context().newPage();
  await other.goto('./');
  await other.getByRole('button', { name: 'Homebrew rules' }).click();
  await page.bringToFront();
  await page.getByRole('button', { name: 'Homebrew rules' }).click();
  await split(page).click();
  await tab(page, 'The Salt Road').click();
  await ult(page).click();
  await other.bringToFront();
  await tab(other, 'The Salt Road').click();
  await expect(ult(other)).toHaveAttribute('aria-checked', 'true');
  await rules(other).getByRole('switch', { name: 'No ammunition counting' }).click();
  await page.bringToFront();
  await expect(ult(page)).toHaveAttribute('aria-checked', 'true');
  await expect(rules(page).getByRole('switch', { name: 'No ammunition counting' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.context().close();
});

test('without a sync code the window has no split', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Homebrew rules' }).click();
  await expect(ult(page)).toBeVisible();
  await expect(split(page)).toHaveCount(0);
  await expect(rules(page)).not.toContainText('Separate rules');
});

test('the tabs fit a small phone in German, also with a long campaign name', async ({ browser }) => {
  const { page } = await joined(browser, 'de', 320);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByRole('button', { name: /Hausregeln/ }).click();
  const window = page.getByRole('dialog', { name: 'Hausregeln' });
  await window.getByRole('switch', { name: 'Eigene Regeln je Kampagne' }).click();
  await window.getByRole('button', { name: LONG }).click();
  const tooWide = await window.evaluate((dialog) =>
    [dialog, ...dialog.querySelectorAll('*')]
      // An inline element (a word in bold) has a clientWidth of 0.
      .filter((element) => element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1)
      .map((element) => `${element.tagName}.${element.className}`),
  );
  expect(tooWide).toEqual([]);
  const low = await window.evaluate(
    (dialog) =>
      [...dialog.querySelectorAll('button')].filter((button) => button.getBoundingClientRect().height < 43.5).length,
  );
  expect(low).toBe(0);
  await page.context().close();
});
