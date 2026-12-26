// The game master's area: the start page's line, the monster list from MPMB's SRD creatures, the
// condensed stat block with its marks, the dice switch, feet or metres, and the address that keeps the monster.
import { expect, test } from '@playwright/test';

test('the game master opens the monster list and reads a stat block', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: /^Game master/ }).click();
  await expect(page.getByRole('heading', { name: 'Game master', exact: true })).toBeVisible();
  // A first visit opens Session, with what to do there first.
  await page.getByRole('link', { name: 'Monsters', exact: true }).click();
  await expect(page).toHaveURL(/#\/dm\/monsters$/);
  // Never an empty page: the list's first monster, until one was looked at.
  await expect(page.locator('.block').getByRole('heading', { name: 'Aboleth' })).toBeVisible();
  const list = page.locator('.list');
  await expect(list.getByRole('link')).toHaveCount(331);

  // Search and a filter narrow the list; the count says how far (Wolf, Dire Wolf, Giant Wolf Spider, Werewolf, Winter Wolf).
  await page.getByLabel('Search').fill('wolf');
  await expect(list.getByRole('link')).toHaveCount(5);
  await expect(page.getByText('5 of 331')).toBeVisible();
  await page.getByLabel('Search').fill('');
  await page.getByLabel('Kind').selectOption('Elemental');
  await expect(list.getByRole('link')).toHaveCount(17);
  await page.getByLabel('Kind').selectOption('');

  await list.getByRole('link', { name: /^Wolf/ }).click();
  await expect(page).toHaveURL(/#\/dm\/monsters\/srd%3Awolf$/);
  const block = page.locator('.block');
  await expect(block.getByRole('heading', { name: 'Wolf' })).toBeVisible();
  // Saves: the Dexterity save is +2, its check +2; the label reads both.
  await expect(block.getByLabel('Dexterity: save +2, check +2')).toBeVisible();
  // Metres first (the group's way); averages always, the dice behind the switch.
  const bite = block.locator('.entry', { hasText: 'Bite.' });
  await expect(bite).toContainText('Melee Attack Roll: +4, reach 1.5 m. Hit: 5 Piercing damage.');
  await expect(bite.locator('.hit')).toHaveText('+4');
  await expect(bite.locator('.cond')).toHaveText('Prone');
  await page.getByRole('switch', { name: 'Damage dice' }).click();
  await expect(bite.locator('.dmg')).toHaveText('5 (1d6 + 2)');
  await page.getByRole('button', { name: 'Imperial' }).click();
  await expect(bite).toContainText('reach 5 ft');
  await expect(page.getByRole('button', { name: 'Imperial' })).toHaveAttribute('aria-pressed', 'true');

  // A reload opens the same monster with the same settings.
  await page.reload();
  await expect(page.locator('.block').getByRole('heading', { name: 'Wolf' })).toBeVisible();
  await expect(page.locator('.block .entry', { hasText: 'Bite.' }).locator('.dmg')).toHaveText('5 (1d6 + 2)');
  await expect(page.locator('.block .entry', { hasText: 'Bite.' })).toContainText('reach 5 ft');
  await expect(page).toHaveTitle('Game master · MPMB Web');

  // Back in the list without a monster in the address: the one looked at last.
  await page.getByRole('link', { name: 'Fight', exact: true }).click();
  await page.getByRole('link', { name: 'Monsters', exact: true }).click();
  await expect(page).toHaveURL(/#\/dm\/monsters$/);
  await expect(page.locator('.block').getByRole('heading', { name: 'Wolf' })).toBeVisible();

  // German: the area's own words, the SRD's texts stay English.
  await page.goto('./');
  await expect(page).toHaveTitle('MPMB Web: character sheet for D&D 5.5e (2024)');
  await page.getByRole('button', { name: 'Deutsch' }).click();
  await expect(page).toHaveTitle('MPMB Web: Charakterbogen für D&D 5.5e (2024)');
  await page.getByRole('link', { name: /^Spielleitung/ }).click();
  await page.getByRole('link', { name: 'Monster', exact: true }).click();
  await page.locator('.list').getByRole('link', { name: /^Wolf/ }).click();
  await expect(page.getByText('Rettungswürfe')).toBeVisible();
  await expect(page.locator('.block .entry', { hasText: 'Bite.' })).toHaveAttribute('lang', 'en');

  await page
    .getByRole('link', { name: /Charaktere/ })
    .first()
    .click();
  await expect(page).toHaveURL(/#\/$/);
});

test('on a painted bar the place under the mouse stays readable', async ({ page }) => {
  // Campfire by day paints the bar dark, with pale letters, while the page's own hover ground is pale too.
  await page.addInitScript(
    "localStorage.setItem('mpmb-web.look', JSON.stringify({ theme: 'campfire', mode: 'light' }))",
  );
  await page.goto('./#/dm/session');
  const fight = page.locator('.top').getByRole('link', { name: 'Fight', exact: true });
  await fight.click();
  await expect(fight).toHaveAttribute('aria-current', 'page');
  await fight.hover();
  await expect(fight).toHaveCSS('color', 'rgb(255, 243, 207)');
  await expect(fight).toHaveCSS('background-color', /\/ 0\.09\)$/);
});
