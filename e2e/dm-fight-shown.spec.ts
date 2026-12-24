// Whose stat block is open in the fight: a player on their own turn, a monster that just fell, and the way on from
// there. And what the fight's encounter says while it runs. Made-up names only.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative and hit points the test types in */
import { expect, test, type Page } from '@playwright/test';
import { begin, encounter, go, party, press } from './dm-prepare.ts';

const row = (page: Page, name: string) => page.locator('.order .row').filter({ hasText: name });
const shown = (page: Page) => page.locator('.main h2');
const eyebrow = (page: Page) => page.locator('.eyebrow p');

/** Ana's turn, then two monsters, then Bo. */
async function fight(page: Page): Promise<void> {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The mill', 'Goblin Warrior', 'Wolf');
  await party(page, 'Ana, Bo');
  await begin(page, { Ana: 20, 'Goblin Warrior': 15, Wolf: 10, Bo: 5 });
  await expect(shown(page)).toHaveText('Goblin Warrior');
}

['One', 'All'].forEach((blocks) => {
  test(`a player opens on their own turn, for a condition of theirs (stat blocks: ${blocks})`, async ({ page }) => {
    await fight(page);
    await press(page, blocks);
    await row(page, 'Ana').click();
    await expect(shown(page)).toHaveText('Ana');
    await expect(eyebrow(page)).toHaveText("Ana's turn");
    await press(page, '+ Condition');
    await page.locator('.main').getByRole('combobox').selectOption('concentrating');
    await press(page, 'Put on');
    await expect(row(page, 'Ana')).toContainText('Concentrating');
    await expect(row(page, 'Goblin Warrior')).not.toContainText('Concentrating');

    // Back to the monster that acts next, and with the next turn too.
    await press(page, 'Up next: Goblin Warrior');
    await expect(shown(page)).toHaveText('Goblin Warrior');
    await row(page, 'Ana').click();
    await press(page, 'Next turn: Goblin Warrior');
    await expect(shown(page)).toHaveText('Goblin Warrior');
    await expect(eyebrow(page)).toHaveText('Its turn');
  });

  test(`a second tap on Damage never hits the next monster (stat blocks: ${blocks})`, async ({ page }) => {
    await fight(page);
    await press(page, blocks);
    // On the player's turn, without a tap in the order: the block came by itself.
    const damage = page.locator('.main').getByRole('button', { name: '− Damage' });
    const amount = page.getByLabel('How much');
    await damage.click();
    await amount.fill('99');
    await amount.press('Enter');
    await expect(row(page, 'Goblin Warrior')).toContainText('Slain');
    await expect(shown(page)).toHaveText('Goblin Warrior');
    await expect(eyebrow(page)).toHaveText('Slain just now');
    await expect(row(page, 'Goblin Warrior')).toHaveAttribute('aria-pressed', 'true');
    await damage.click();
    await amount.fill('5');
    await amount.press('Enter');
    await expect(row(page, 'Wolf').locator('.hp b')).toHaveText('11');

    // The number was wrong: it is healed right there.
    await press(page, '+ Heal');
    await amount.fill('3');
    await amount.press('Enter');
    await expect(shown(page)).toHaveText('Goblin Warrior');
    await expect(row(page, 'Goblin Warrior').locator('.hp b')).toHaveText('3');
    await damage.click();
    await amount.fill('3');
    await amount.press('Enter');

    // On by the word at the top right, or with the next turn.
    await press(page, 'Up next: Wolf');
    await expect(shown(page)).toHaveText('Wolf');
    await expect(eyebrow(page)).toHaveText('Up next, after Ana');
    await damage.click();
    await amount.fill('99');
    await amount.press('Enter');
    await expect(shown(page)).toHaveText('Wolf');
    await press(page, 'Next turn: Bo');
    await expect(shown(page)).toHaveText('Bo');
    // And back a turn: that one is over, so nobody is "slain just now".
    await press(page, 'Back');
    await expect(eyebrow(page)).toHaveText("Ana's turn");
  });
});

test('the encounter of a running fight leads to it, and its notes are read there', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The bridge', 'Wolf');
  await encounter(page, 'The mill', 'Goblin Warrior');
  await party(page, 'Ana');
  const notes = page.getByLabel('Notes');
  await notes.fill('The boss flees at half.\nThe rest fight on.');
  await notes.press('Tab');
  await begin(page, { Ana: 20, 'Goblin Warrior': 15 });

  const read = page.getByRole('region', { name: 'Notes' });
  await expect(read).toContainText('The boss flees at half.');
  await expect(read.getByRole('button')).toHaveCount(0);

  // Written on in the middle of the fight, and now too long to stand there whole.
  await go(page, 'Encounters');
  const toFight = page.getByRole('link', { name: 'To the fight' });
  await expect(toFight).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the fight' })).toHaveCount(0);
  await expect(page.getByText('A fight is still running')).toHaveCount(0);
  await notes.fill(Array.from({ length: 12 }, (_, line) => `Line ${line + 1}`).join('\n'));
  await toFight.click();
  await expect(read).toContainText('Line 12');
  const height = async () => (await read.boundingBox())!.height;
  const folded = await height();
  await press(page, 'Show all');
  expect(await height()).toBeGreaterThan(folded);
  await press(page, 'Show less');
  expect(await height()).toBe(folded);
  await expect(read.getByRole('button', { name: 'Show all' })).toBeFocused();

  // Starting over asks first; another encounter says that its start ends this fight, as before.
  await go(page, 'Encounters');
  await press(page, 'Start over');
  await expect(page.getByRole('alert')).toContainText('That ends the running fight');
  await press(page, 'Keep');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await press(page, 'Start over');
  await page.getByRole('alert').getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('dialog', { name: 'Initiative' }).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: /^The bridge/ }).click();
  await expect(page.getByText('A fight is still running: The mill.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the fight' })).toBeVisible();
});

test('the scroll bar’s room is taken on every page of the area, and nowhere else', async ({ page }) => {
  const overflow = () => page.evaluate<string>('getComputedStyle(document.documentElement).overflowY');
  await page.goto('./#/dm/fight');
  await expect(page.locator('.empty')).toBeVisible();
  expect(await overflow()).toBe('scroll');
  await go(page, 'Monsters');
  await expect(page.locator('.block')).toBeVisible();
  expect(await overflow()).toBe('scroll');
  await page.getByRole('link', { name: '← Characters' }).click();
  await expect(page.locator('main.dm-area')).toHaveCount(0);
  expect(await overflow()).toBe('visible');
});
