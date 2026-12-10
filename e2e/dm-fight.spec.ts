// Encounters and the fight (M19, PR 1.3): an encounter prepared, initiative typed in with Enter going round the table,
// turns and rounds, a goblin slain and skipped, "Back", a condition with a timer on a player, a reload in the middle,
// "All", and the end of the fight. The players' names are invented.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative and hit points the test types in */
import { expect, test, type Page } from '@playwright/test';

/** "Next turn" once per name, each naming who comes next. */
const nextTurns = (page: Page, names: string[]): Promise<void> =>
  names.reduce<Promise<void>>(
    (before, next) => before.then(() => page.getByRole('button', { name: `Next turn: ${next}` }).click()),
    Promise.resolve(),
  );

/**
 * An encounter's address. Matches "#/dm/encounters/enc%3A0b6f2c1e"; doesn't match "#/dm/encounters".
 * Try it: https://regex101.com/?regex=%23%5C%2Fdm%5C%2Fencounters%5C%2Fenc%253A%5B0-9a-f-%5D%2B%24&testString=%23%2Fdm%2Fencounters%2Fenc%253A0b6f2c1e
 */
const ENCOUNTER_URL = /#\/dm\/encounters\/enc%3A[0-9a-f-]+$/;
/**
 * The fight's address. Matches "#/dm/fight"; doesn't match "#/dm/fighting".
 * Try it: https://regex101.com/?regex=%23%5C%2Fdm%5C%2Ffight%24&testString=%23%2Fdm%2Ffight
 */
const FIGHT_URL = /#\/dm\/fight$/;

test('the game master prepares an encounter and runs the fight', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page).toHaveURL(ENCOUNTER_URL);
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Ambush at the mill');
  await name.press('Tab');
  await expect(page.locator('.list a[aria-current]')).toContainText('Ambush at the mill');

  // Three monsters: two goblins and a wolf, added from the window that stays open.
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await expect(picker).toContainText('2 in the encounter');
  await picker.getByLabel('Search').fill('wolf');
  await picker.getByRole('button', { name: 'Add Wolf', exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.head .summary')).toHaveText('3 monsters · 3 × CR 1/4');

  await page.getByRole('button', { name: 'Change' }).click();
  await page.getByLabel('Players, separated by commas').fill('Ana, Bo');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.party-names')).toHaveText('Ana, Bo');

  // Initiative: Enter goes round the table; the monsters' rolls are changed by hand so the order is known.
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await window.getByLabel('Initiative of Ana').fill('15');
  await window.getByLabel('Initiative of Ana').press('Enter');
  await expect(window.getByLabel('Initiative of Bo')).toBeFocused();
  await window.getByLabel('Initiative of Bo').fill('3');
  await window.getByLabel('Initiative of Goblin Warrior × 2').fill('12');
  await window.getByLabel('Initiative of Wolf').fill('8');
  await expect(window.locator('ol li .name')).toHaveText(['Ana', 'Goblin Warrior × 2', 'Wolf', 'Bo']);
  await expect(window.locator('ol li .init')).toHaveText(['15', '12', '8', '3']);
  await window.getByRole('button', { name: 'Begin round 1' }).click();
  await expect(page).toHaveURL(FIGHT_URL);

  const order = page.locator('.order .row');
  await expect(order.locator('.name')).toHaveText(['Ana', 'Goblin Warrior 1', 'Goblin Warrior 2', 'Wolf', 'Bo']);
  // A player's turn: the block is the next monster to act.
  await expect(page.locator('.eyebrow')).toContainText('Up next, after Ana');
  await expect(page.locator('.main h2')).toHaveText('Goblin Warrior 1');

  await page.getByRole('button', { name: 'Next turn: Goblin Warrior 1' }).click();
  await expect(page.locator('.eyebrow')).toContainText('Its turn');
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('99');
  await page.getByLabel('How much').press('Enter');
  await expect(page.locator('.main .now')).toContainText('0 of 10 hit points');
  await expect(order.nth(1)).toContainText('Slain');

  // Round 2 skips the slain goblin; "Back" undoes one turn.
  await nextTurns(page, ['Goblin Warrior 2', 'Wolf', 'Bo', 'Ana', 'Goblin Warrior 2']);
  await expect(page.locator('.round b')).toHaveText('2');
  await expect(page.locator('.main h2')).toHaveText('Goblin Warrior 2');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.eyebrow')).toContainText('Up next, after Ana');

  // A condition with a timer on a player, put on while looking at them.
  await order.filter({ hasText: 'Bo' }).click();
  await expect(page.locator('.eyebrow')).toContainText('Looking at · not its turn');
  await page.getByRole('button', { name: '+ Condition' }).click();
  await page.getByRole('combobox').selectOption('frightened');
  await page.getByLabel('Rounds, this one counted').fill('1');
  await page.getByRole('button', { name: 'Put on' }).click();
  await expect(order.filter({ hasText: 'Bo' })).toContainText('Frightened · 1 round left');
  await page.getByRole('button', { name: 'Back to Ana' }).click();
  await expect(page.locator('.main h2')).toHaveText('Goblin Warrior 2');

  // A reload keeps the fight; "All" shows the wolf's block beside it.
  await page.reload();
  await expect(page.locator('.round b')).toHaveText('2');
  await expect(order.filter({ hasText: 'Bo' })).toContainText('Frightened');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.locator('.blocks h2')).toHaveText(['Goblin Warrior 2', 'Wolf']);

  // The condition runs out when round 3 starts.
  await nextTurns(page, ['Goblin Warrior 2', 'Wolf', 'Bo', 'Ana']);
  await expect(page.locator('.round b')).toHaveText('3');
  await expect(order.filter({ hasText: 'Bo' })).not.toContainText('Frightened');

  await page.getByRole('button', { name: 'End the fight' }).click();
  await page.getByRole('button', { name: 'End it' }).click();
  await expect(page.locator('.empty')).toContainText('No fight is running.');
});

// Review of PR 1.3: a field left open stays with its own creature, and a typed note survives a quick tap on "+".
test('a typed name or note survives a tap on +, and an open damage field closes when another creature shows', async ({
  page,
}) => {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page).toHaveURL(ENCOUNTER_URL);
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();

  // Leaving a field by tapping "+" saves twice at once: the second save must keep the first one's text.
  await page.getByLabel('Name', { exact: true }).fill('Bridge toll');
  await page.getByRole('button', { name: 'One more: Goblin Warrior' }).click();
  await page.getByLabel('Notes').fill('They want silver.');
  await page.getByRole('button', { name: 'One more: Goblin Warrior' }).click();
  await expect(page.locator('.stepper b')).toHaveText('3');
  await page.reload();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Bridge toll');
  await expect(page.getByLabel('Notes')).toHaveValue('They want silver.');
  await expect(page.locator('.stepper b')).toHaveText('3');

  await page.getByRole('button', { name: 'Start the fight' }).click();
  await page.getByRole('dialog', { name: 'Initiative' }).getByRole('button', { name: 'Begin round 1' }).click();
  await expect(page).toHaveURL(FIGHT_URL);

  // Damage typed for one goblin, then another tapped: the field closes, nobody is hurt.
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('7');
  await page.locator('.order .row').filter({ hasText: 'Goblin Warrior 2' }).click();
  await expect(page.locator('.main h2')).toHaveText('Goblin Warrior 2');
  await expect(page.getByLabel('How much')).toHaveCount(0);
  await expect(page.locator('.order .hp b')).toHaveText(['10', '10', '10']);
});
