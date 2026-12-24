// A boss with phases: a second stat block added in the editor as a copy, changed as text and in the form, and started in
// a fight under the hit points, with what is new marked; taken back when it was too early; kept over a reload.
/* eslint-disable ts-patterns/no-magic-numbers -- hit points and counts of the invented boss */
import { expect, test, type Page } from '@playwright/test';
import { encounterStored } from './dm-prepare.ts';

const KEEPER = [
  'The Bellkeeper',
  'Large Undead, CR 6',
  'AC 15, HP 136 (16d10+48), Speed 9 m, Initiative +1',
  'STR 19 DEX 12 CON 17 INT 10 WIS 14 CHA 15',
  '',
  'Traits',
  'Legendary Resistance (2/Day). It chooses to succeed.',
  '',
  'Actions',
  'Anchor Chain. +7 to hit, reach 4.5 m. Hit: 13 (2d8+4) bludgeoning damage.',
].join('\n');

/** An own monster's address. Matches "#/dm/monsters/own%3A0b6f"; doesn't match "#/dm/monsters/own%3A0b6f/edit". */
const OWN_URL = /#\/dm\/monsters\/own%3A[0-9a-f-]+$/;

const pressed = (page: Page) => page.locator('.phases [aria-pressed="true"]');
const block = (page: Page) => page.getByLabel('Stat block', { exact: true });

/** The Bellkeeper with a second phase, "The Bell Cracks"; its page in the monster list is open. */
async function makeBoss(page: Page): Promise<void> {
  await page.goto('./#/dm/new');
  await expect(page.getByRole('button', { name: '+ Add a phase' })).toHaveCount(0);
  await block(page).fill(KEEPER);
  await page.getByRole('button', { name: '+ Add a phase' }).click();
  await expect(pressed(page)).toHaveText('Phase 2');
  await expect(page.getByLabel('Name of the phase')).toBeFocused();
  await page.getByLabel('Name of the phase').fill('The Bell Cracks');
  await page.getByLabel('Hit points when it starts').selectOption('A number of my own …');
  // It started as a copy; changed as text, then in the form.
  await expect(block(page)).toHaveValue(KEEPER);
  await block(page).fill(
    `${KEEPER.replace('2d8+4', '2d12+4').replace('Hit: 13', 'Hit: 17')}\nShards of Bronze (Recharge 5–6). DC 15 Dexterity save.`,
  );
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await page.getByLabel('Armour class').fill('13');
  // The number is missing: it says so and saves nothing.
  await page.getByRole('button', { name: 'Phase 1' }).click();
  await expect(page.locator('.block .tile.ac')).toContainText('15');
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page.getByRole('alert')).toContainText('how many hit points phase 2 starts with');
  await expect(pressed(page)).toHaveText('Phase 2');
  await page.getByLabel('Starts with').fill('80');
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page).toHaveURL(OWN_URL);
}

/** An encounter with the boss and one player, begun; the boss has the first turn. */
async function beginFight(page: Page): Promise<void> {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await encounterStored(page);
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('Bellkeeper');
  await picker.getByRole('button', { name: 'Add The Bellkeeper', exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ana');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Start the fight' }).click();
  await page.getByLabel('Initiative of Ana').fill('1');
  await page.getByLabel('Initiative of The Bellkeeper').fill('20');
  await page.getByRole('button', { name: 'Begin round 1' }).click();
}

test('a boss gets a second phase in the editor, and the monster list shows both', async ({ page }) => {
  await makeBoss(page);
  await page.reload();
  await expect(page.locator('.block .tile.ac')).toContainText('15');
  await page.getByRole('button', { name: 'Phase 2: The Bell Cracks' }).click();
  await expect(page.locator('.block .tile.ac')).toContainText('13');
  await expect(page.locator('.block')).toContainText('Shards of Bronze');

  // Changing the monster keeps the phase; a rename goes through it; looking at it is no change to ask about.
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: 'Phase 2', exact: true }).click();
  await expect(page.getByLabel('Starts with')).toHaveValue('80');
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(OWN_URL);
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await block(page).fill(KEEPER.replace('The Bellkeeper', 'The Bell Warden'));
  await page.getByRole('button', { name: 'Phase 2', exact: true }).click();
  await expect(page.locator('.preview h2')).toHaveText('The Bell Warden');
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page.locator('.block h2')).toHaveText('The Bell Warden');

  // Removed only after asking, and then gone.
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: 'Phase 2', exact: true }).click();
  await page.getByRole('button', { name: 'Remove phase 2' }).click();
  await page.getByRole('button', { name: 'Keep' }).click();
  await page.getByRole('button', { name: 'Remove phase 2' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.phases')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page).toHaveURL(OWN_URL);
  await expect(page.locator('.block .tile.ac')).toContainText('15');
  await expect(page.locator('.phases')).toHaveCount(0);
});

test('the boss changes its phase in a fight, and goes back when it was too early', async ({ page }) => {
  await makeBoss(page);
  await beginFight(page);

  const main = page.locator('.main');
  const start = page.getByRole('button', { name: 'Start phase 2: The Bell Cracks' });
  await page.getByRole('group', { name: 'Legendary Resistance' }).getByRole('button').first().click();
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('75');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(main.locator('.hp .now')).toContainText('61');
  await expect(main.locator('.change')).toHaveCount(0);

  await start.click();
  await expect(main.locator('.phase')).toContainText('Phase 2: The Bell Cracks since round 1');
  await expect(main.locator('.hp .now')).toContainText('80');
  await expect(main.locator('.tile.ac')).toContainText('13');
  await expect(main.locator('.entry', { hasText: 'Anchor Chain.' }).locator('.change')).toHaveText('Changed');
  await expect(main.locator('.entry', { hasText: 'Shards of Bronze' }).locator('.change')).toHaveText('New');
  // What was used stays used, over a reload too.
  await page.reload();
  await expect(main.locator('.phase')).toContainText('Phase 2');
  await expect(page.getByRole('group', { name: 'Legendary Resistance' }).locator('[aria-pressed="true"]')).toHaveCount(
    1,
  );

  await page.getByRole('button', { name: 'Back to phase 1' }).click();
  await expect(main.locator('.hp .now')).toContainText('61');
  await expect(main.locator('.tile.ac')).toContainText('15');
  await expect(start).toBeVisible();
});

test('two quick taps start one phase, not two', async ({ page }) => {
  await makeBoss(page);
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await page.getByRole('button', { name: '+ Add a phase' }).click();
  await page.getByRole('button', { name: '+ Add a phase' }).click();
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page).toHaveURL(OWN_URL);
  await beginFight(page);

  await page.getByRole('button', { name: 'Start phase 2: The Bell Cracks' }).click();
  const bar = page.locator('.main .phase');
  await expect(bar).toContainText('Phase 2');
  // Past the pause after that tap. "Start phase 4" then takes the very place of "Start phase 3".
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Start phase 3' }).dblclick();
  await expect(bar).toContainText('Phase 3 since round 1');
  await expect(page.getByRole('button', { name: 'Start phase 4' })).toBeVisible();
});
