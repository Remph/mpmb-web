// Corrections while a fight runs: a number changed by a tap on it, someone who joins late, and a fight begun before every
// number was known. The turn stays with whoever has it.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative the test types in */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { begin, encounter, go, party, press } from './dm-prepare.ts';

const names = (page: Page) => page.locator('.order .row .name');
const number = (page: Page, name: string) => page.getByRole('button', { name: `Change the initiative of ${name}` });
const box = (page: Page, name: string) => page.getByRole('textbox', { name: `Initiative of ${name}`, exact: true });
const turn = (page: Page) => page.locator('.order .now .name');

async function prepare(page: Page, ...monsters: string[]): Promise<void> {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'Ambush at the mill', ...monsters);
  await party(page, 'Ana, Bo');
}

test('a number in the order is changed by a tap, and the turn stays with whoever has it', async ({ page }) => {
  await prepare(page, 'Wolf', 'Ogre');
  await begin(page, { Ana: 15, Bo: 3, Wolf: 12, Ogre: 8 });
  await press(page, 'Next turn: Wolf');
  await expect(turn(page)).toHaveText('Wolf');

  // Bo had 18, not 3: the box takes the number, Enter closes it, and the focus goes along with the row.
  await number(page, 'Bo').click();
  await expect(box(page, 'Bo')).toBeFocused();
  await box(page, 'Bo').fill('18');
  await expect(names(page)).toHaveText(['Ana', 'Wolf', 'Ogre', 'Bo']);
  await box(page, 'Bo').press('Enter');
  await expect(names(page)).toHaveText(['Bo', 'Ana', 'Wolf', 'Ogre']);
  await expect(number(page, 'Bo')).toBeFocused();
  await expect(turn(page)).toHaveText('Wolf');
  await expect(page.locator('.turnof b')).toHaveText('3 of 4');

  // Escape takes the typing back, and what is no number changes nothing.
  await number(page, 'Ana').click();
  await box(page, 'Ana').fill('1');
  await box(page, 'Ana').press('Escape');
  await expect(number(page, 'Ana')).toHaveText('15');
  await number(page, 'Ana').click();
  await box(page, 'Ana').fill('-');
  await box(page, 'Ana').press('Enter');
  await expect(number(page, 'Ana')).toHaveText('15');

  // Tapping on, also straight on "Next turn", takes the number first: the ogre now acts before the wolf, so Bo is next.
  await number(page, 'Ogre').click();
  await box(page, 'Ogre').fill('14');
  await page.getByRole('button', { name: /^Next turn/ }).click();
  await expect(names(page)).toHaveText(['Bo', 'Ana', 'Ogre', 'Wolf']);
  await expect(turn(page)).toHaveText('Bo');
  await expect(page.locator('.round b')).toHaveText('2');

  // "Back" finds the wolf where it now stands; a reload keeps it all.
  await press(page, 'Back');
  await expect(turn(page)).toHaveText('Wolf');
  await expect(page.locator('.round b')).toHaveText('1');
  await page.reload();
  await expect(names(page)).toHaveText(['Bo', 'Ana', 'Ogre', 'Wolf']);
  await expect(turn(page)).toHaveText('Wolf');
});

/** A press as long as a hand's: what moves when the box is left moves under a mouse button still held down. */
const HELD_MS = 90;
async function pressLong(page: Page, target: Locator): Promise<void> {
  await target.hover();
  await page.mouse.down();
  await page.waitForTimeout(HELD_MS);
  await page.mouse.up();
}

test('a click on another row or number, straight after typing one, gets where it was meant', async ({ page }) => {
  await prepare(page, 'Wolf', 'Ogre');
  await begin(page, { Ana: 15, Bo: 3, Wolf: 12, Ogre: 8 });
  const row = (name: string) => page.locator('.order .row').filter({ hasText: name });

  // Bo's row moves to the top, and every other one down.
  await number(page, 'Bo').click();
  await box(page, 'Bo').fill('18');
  await pressLong(page, number(page, 'Wolf'));
  await expect(names(page)).toHaveText(['Bo', 'Ana', 'Wolf', 'Ogre']);
  await expect(box(page, 'Wolf')).toBeFocused();
  await box(page, 'Wolf').fill('20');
  await pressLong(page, row('Ogre'));
  await expect(names(page)).toHaveText(['Wolf', 'Bo', 'Ana', 'Ogre']);
  await expect(row('Ogre')).toHaveAttribute('aria-pressed', 'true');
  await expect(row('Ogre')).toBeFocused();
  await expect(turn(page)).toHaveText('Ana');
});

/** A tap as on an iPad, which leaves the cursor in the box. */
const tapOnly = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).evaluate((button: { click: () => void }) => button.click());

test('a number still being typed doesn’t bring back a fight that ended', async ({ context }) => {
  const page = await context.newPage();
  await prepare(page, 'Wolf');
  await begin(page, { Ana: 15, Bo: 3, Wolf: 12 });
  await number(page, 'Bo').click();
  await box(page, 'Bo').fill('18');
  await tapOnly(page, 'End the fight');
  await tapOnly(page, 'End it');
  const over = (tab: Page) => tab.getByRole('heading', { name: 'No fight is running' });
  await expect(over(page)).toBeVisible();
  await page.reload();
  await expect(over(page)).toBeVisible();

  // The same when another tab ends it.
  await go(page, 'Encounters');
  await page.getByRole('link', { name: /Ambush at the mill/ }).click();
  await begin(page, { Ana: 15, Bo: 3, Wolf: 12 });
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(names(other)).toHaveCount(3);
  await page.bringToFront();
  await number(page, 'Bo').click();
  await box(page, 'Bo').fill('18');
  await tapOnly(other, 'End the fight');
  await tapOnly(other, 'End it');
  await expect(over(page)).toBeVisible();
  await other.reload();
  await expect(over(other)).toBeVisible();
});

test('a late player, more monsters and an NPC join the fight that runs', async ({ page }) => {
  await prepare(page, 'Wolf');
  await begin(page, { Ana: 15, Bo: 3, Wolf: 12 });
  await press(page, 'Next turn: Wolf');

  await press(page, '+ Add to the fight');
  const window = page.getByRole('dialog', { name: 'Add to the fight' });
  await expect(window).toContainText('The whole party is in the fight.');
  await expect(window.getByRole('button', { name: 'Into the fight' })).toBeDisabled();
  // Someone new at the table: typed, and their number next.
  await press(window, '+ Type a name');
  await window.getByLabel('Names, separated by commas').fill('Cleo');
  await window.getByLabel('Names, separated by commas').press('Enter');
  await expect(window.getByLabel('Initiative of Cleo')).toBeFocused();
  await window.getByLabel('Initiative of Cleo').fill('13');
  // Two more wolves, who stand first in the list and take their kind's number.
  await expect(window.locator('.found li').first()).toContainText('Wolf');
  await expect(window.locator('.found li').first()).toContainText('1 in the fight');
  await press(window, 'Add Wolf to the fight');
  await press(window, 'Add Wolf to the fight');
  await expect(window.locator('.coming')).toContainText('Wolf × 2');
  await expect(window.getByLabel('Initiative of Wolf')).toHaveValue('12');
  // An NPC who fights along, with a name of their own.
  await window.getByRole('button', { name: 'NPCs, fight with you' }).click();
  await window.getByLabel('Search').fill('guard');
  await press(window, 'Add Guard to the fight');
  const npc = window.getByLabel('Name of the NPC');
  await expect(npc).toBeFocused();
  await npc.fill('Captain Orla');
  await window.getByLabel('Initiative of Captain Orla').fill('5');
  // A name left in its field comes in too, before the window goes.
  await window.getByLabel('Names, separated by commas').fill('Dov');
  await press(window, 'Into the fight');
  await expect(window.getByLabel('Initiative of Dov')).toBeFocused();
  await window.getByLabel('Initiative of Dov').fill('1');
  await press(window, 'Into the fight');

  const all = ['Ana', 'Cleo', 'Wolf', 'Wolf 2', 'Wolf 3', 'Captain Orla', 'Bo', 'Dov'];
  await expect(window).toHaveCount(0);
  await expect(names(page)).toHaveText(all);
  await expect(turn(page)).toHaveText('Wolf');
  await page.reload();
  await expect(names(page)).toHaveText(all);
  await expect(turn(page)).toHaveText('Wolf');
  // The new names are the party's from now on; the prepared encounter stays as it was.
  await page.getByRole('link', { name: 'Encounters', exact: true }).click();
  await expect(page.getByRole('switch')).toHaveText(['Ana', 'Bo', 'Cleo', 'Dov']);
  await expect(page.locator('.head .summary')).toContainText('1 monster');
});

test('a fight can begin before every number is known, and says whose is missing', async ({ page }) => {
  await prepare(page, 'Wolf');
  await press(page, 'Start the fight');
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await window.getByLabel('Initiative of Wolf').fill('12');
  // A double tap doesn't answer the question that the first one asked.
  await window.getByRole('button', { name: 'Begin round 1' }).dblclick();
  await expect(window.getByRole('status')).toHaveText(/^Ana and Bo have no number yet/);
  await window.getByLabel('Initiative of Ana').fill('15');
  await expect(window.getByRole('status')).toHaveText(/^Bo has no number yet/);
  await window.getByLabel('Initiative of Bo').fill('3');
  await expect(window.getByRole('button', { name: 'Begin round 1' })).toBeVisible();
  await window.getByLabel('Initiative of Bo').fill('');
  await page.waitForTimeout(700);
  await press(window, 'Begin anyway');
  await expect(names(page)).toHaveText(['Ana', 'Wolf', 'Bo']);

  // Typed once it is known, on the row itself.
  await expect(number(page, 'Bo')).toHaveText('–');
  await number(page, 'Bo').click();
  await box(page, 'Bo').fill('20');
  await box(page, 'Bo').press('Enter');
  await expect(names(page)).toHaveText(['Bo', 'Ana', 'Wolf']);
  await expect(turn(page)).toHaveText('Ana');
});
