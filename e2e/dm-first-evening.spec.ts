// The first evening as game master: the start page's tile opens Session with three steps, each filled button is the next
// step's, and the steps go for good after the first fight. Someone who had anything here before never sees them.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative the test types in */
import { expect, test, type Page } from '@playwright/test';
import { begin, encounter, party, press } from './dm-prepare.ts';

const steps = (page: Page) => page.getByRole('region', { name: 'Your first evening as game master' });
const tile = (page: Page) => page.getByRole('link', { name: /^Game master/ });
/** The one filled button of the steps. */
const next = (page: Page) => steps(page).locator('.primary');

test('someone new is led from the start page to the end of their first fight', async ({ page }) => {
  await page.goto('./');
  await tile(page).click();
  await expect(page).toHaveURL(/#\/dm\/session$/);
  await expect(next(page)).toHaveText('Name the party');

  // Who plays: the button opens the party's own field below.
  await next(page).click();
  const names = page.getByLabel('Names, separated by commas');
  await expect(names).toBeFocused();
  await names.fill('Ana, Bo');
  await names.press('Enter');
  await expect(steps(page)).toContainText('✓ Ana, Bo');

  // What they meet: an encounter counts once somebody is in it.
  await expect(next(page)).toHaveText('+ Encounter');
  await next(page).click();
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toBeFocused();
  await name.fill('Ambush at the mill');
  await name.press('Tab');
  const session = page.getByRole('link', { name: 'Session', exact: true });
  await session.click();
  await expect(next(page)).toHaveText('To the encounter');
  await expect(steps(page)).not.toContainText('✓ Ambush');
  await next(page).click();
  await press(page, '+ Add monsters');
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('Wolf');
  await press(picker, 'Add Wolf');
  await press(picker, 'Done');

  // At the table.
  await session.click();
  await expect(steps(page)).toContainText('✓ Ambush at the mill');
  await expect(next(page)).toHaveText('To the encounter');
  await next(page).click();
  await begin(page, { Ana: 15, Bo: 3, Wolf: 8 });
  await session.click();
  await expect(steps(page)).toContainText('Your first fight is running.');
  await next(page).click();
  await press(page, 'End the fight');
  await press(page, 'End it');
  await expect(page.getByRole('heading', { name: 'No fight is running' })).toBeVisible();

  // Over for good, also after a reload; the tile leads to the monster list again.
  await session.click();
  await expect(page.getByText('Ana').first()).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
  await page.goto('./');
  await tile(page).click();
  await expect(page.locator('.block').getByRole('heading', { level: 2 })).toBeVisible();
  await expect(page).toHaveURL(/#\/dm$/);
});

test('the steps go in every open tab once the first fight is over', async ({ context }) => {
  const notes = await context.newPage();
  await notes.goto('./#/dm/session');
  await expect(steps(notes)).toBeVisible();
  const fight = await context.newPage();
  await fight.goto('./#/dm/encounters');
  await encounter(fight, 'Ambush at the mill', 'Wolf');
  await party(fight, 'Ana');
  await begin(fight, { Ana: 15, Wolf: 8 });
  await expect(steps(notes)).toContainText('Your first fight is running.');
  await press(fight, 'End the fight');
  await press(fight, 'End it');
  await expect(notes.getByText('Ana').first()).toBeVisible();
  await expect(steps(notes)).toHaveCount(0);
});

test('Back from the first evening leads to the start page, and a reload stays where one is', async ({ page }) => {
  await page.goto('./');
  await tile(page).click();
  await expect(steps(page)).toBeVisible();
  await page.goBack();
  await expect(tile(page)).toBeVisible();

  await tile(page).click();
  await expect(steps(page)).toBeVisible();
  await page.getByRole('link', { name: 'Monsters', exact: true }).click();
  await expect(page.locator('.list').getByRole('link').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('.list').getByRole('link').first()).toBeVisible();
  await expect(page).toHaveURL(/#\/dm\/monsters$/);
});

test('someone with a party from before the steps lands in the monster list and never sees them', async ({ page }) => {
  await page.goto('./#/dm/session');
  await press(page, '+ Type a name');
  await page.getByLabel('Names, separated by commas').fill('Ana');
  await press(page, 'Done');
  await expect(steps(page)).toContainText('✓ Ana');
  // As a version without the steps left it: the campaign, and settings that say nothing about them.
  await page.evaluate(`{
    const { firstEvening, ...rest } = JSON.parse(localStorage.getItem('mpmb-web.dm'));
    localStorage.setItem('mpmb-web.dm', JSON.stringify(rest));
  }`);
  await page.goto('./');
  await page.reload();
  await tile(page).click();
  await expect(page.locator('.block').getByRole('heading', { level: 2 })).toBeVisible();
  await expect(page).toHaveURL(/#\/dm$/);
  await page.getByRole('link', { name: 'Session', exact: true }).click();
  await expect(page.getByText('Ana').first()).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
});

test('a tab tapped before the campaigns are read is where one stays', async ({ page }) => {
  // Each write comes back this late; the area reads its campaigns after one or two of them.
  const HELD_MS = 700;
  await page.addInitScript(`{
    const add = IDBTransaction.prototype.addEventListener;
    IDBTransaction.prototype.addEventListener = function (type, listener, options) {
      const held = type === 'complete' && this.mode === 'readwrite' && this.objectStoreNames.contains('campaigns');
      const late = (event) => setTimeout(() => listener(event), ${HELD_MS});
      return add.call(this, type, held ? late : listener, options);
    };
  }`);
  await page.goto('./');
  await tile(page).click();
  await page.getByRole('link', { name: 'Monsters', exact: true }).click();
  await expect(page).toHaveURL(/#\/dm\/monsters$/);
  await page.waitForTimeout(3 * HELD_MS);
  await expect(page).toHaveURL(/#\/dm\/monsters$/);
  await expect(page.locator('.list').getByRole('link').first()).toBeVisible();
  // The steps wait where they belong.
  await page.getByRole('link', { name: 'Session', exact: true }).click();
  await expect(steps(page)).toBeVisible();
});
