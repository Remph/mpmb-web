// A monster's spells are read where they stand in its stat block, and its hit points can be rolled as a fight begins.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative and hit points of the test's monsters */
import { expect, test, type Page } from '@playwright/test';
import { begin, encounter, party, press } from './dm-prepare.ts';
import { READING } from './hand-out-table.ts';

const initiative = (page: Page) => page.getByRole('dialog', { name: 'Initiative' });

/** Every die shows its highest number, or its lowest. */
const loadDice = (page: Page, high: boolean) =>
  page.evaluate(
    (value) => {
      Math.random = () => value;
    },
    high ? 0.9999 : 0,
  );

test('a tap on a spell in the stat block opens its text, with the save DC of whoever casts it', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The tower', 'Mage');
  await party(page, 'Ana');
  await begin(page, { Ana: 5, Mage: 15 });

  const spells = page.locator('.main').getByRole('button', { name: 'Fireball', exact: true });
  await expect(spells).toBeVisible({ timeout: READING });
  await spells.click();
  const window = page.getByRole('dialog', { name: /Fireball/ });
  await expect(window).toContainText('Mage');
  await expect(window).toContainText('Level 3 · Evocation');
  await expect(window).toContainText('Dexterity save');
  await expect(window).toContainText('DC 14');
  await expect(window).toContainText('28 (8d6)');
  // In metres, as the rest of the area.
  await expect(window).toContainText('45 m');
  await page.keyboard.press('Escape');
  await expect(window).toHaveCount(0);
  await expect(spells).toBeFocused();

  // One named in a sentence, with its uses beside it: the dots are still the dots.
  const step = page.locator('.main').getByRole('button', { name: 'Misty Step', exact: true });
  await step.click();
  await expect(page.getByRole('dialog', { name: /Misty Step/ })).toContainText('Bonus action');
  await press(page.getByRole('dialog', { name: /Misty Step/ }), 'Close');
  const dots = page.getByRole('group', { name: /^Fly:/ });
  await dots.getByRole('button').click();
  await expect(dots.locator('[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the monster list shows them too, and words that only sound like a spell stay words', async ({ page }) => {
  await page.goto('./#/dm/monsters');
  await page.getByLabel('Search').fill('Priest');
  await page.getByRole('link', { name: /^Priest Medium/ }).click();
  const block = page.locator('.block');
  await block.getByRole('button', { name: 'Spirit Guardians', exact: true }).click({ timeout: READING });
  await expect(page.getByRole('dialog', { name: /Spirit Guardians/ })).toContainText('DC 13');
  await press(page.getByRole('dialog'), 'Close');
  await expect(block.getByRole('button', { name: 'Light', exact: true })).toHaveCount(1);
});

test("a pasted monster's spells keep the space after their names and lose the marks round them", async ({ page }) => {
  await page.goto('./#/dm/new');
  await page
    .getByLabel('Stat block')
    .fill(
      [
        'Reeve of Crows',
        'HP 40 (9d8)',
        '',
        'Actions',
        'Spellcasting. The reeve casts one of these spells (spell save DC 17):',
        '- **At Will:** *Light, Mage Hand*',
        '- **2/Day Each:** Animate Dead (level 5 version), Fly',
      ].join('\n'),
    );
  await press(page, 'Save monster');
  await expect(page).toHaveURL(/#\/dm\/monsters\/own/);
  await encounter(page, 'The mill', 'Reeve of Crows');
  await party(page, 'Ana');
  await begin(page, { Ana: 5, 'Reeve of Crows': 15 });

  const block = page.locator('.main .block');
  const animate = block.getByRole('button', { name: 'Animate Dead', exact: true });
  await expect(animate).toBeVisible({ timeout: READING });
  await expect(block).toContainText('At Will: Light, Mage Hand');
  await expect(block).not.toContainText('*');
  // As it is drawn: the space is in the text also when the layout swallows it.
  expect(await block.locator('.spell').first().innerText()).toContain('Animate Dead (level 5 version)');
  await animate.click();
  await expect(page.getByRole('dialog')).toContainText('Level 3 · Necromancy · cast here at level 5');
  await press(page.getByRole('dialog'), 'Close');
  await block.getByRole('button', { name: 'Light', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Cantrip · Evocation');
});

test("a switch rolls every monster's hit points before round 1, and those of one who joins later", async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The mill', 'Goblin Warrior');
  await press(page, 'One more: Goblin Warrior');
  await party(page, 'Ana');
  await expect(page.getByText('Hit points are the average.')).toBeVisible();
  await press(page, 'Start the fight');
  const window = initiative(page);
  await expect(window).not.toContainText('10 hit points');
  await loadDice(page, true);
  await window.getByRole('switch', { name: 'Roll hit points' }).click();
  await expect(window).toContainText('18, 18 hit points');
  const typed = window.getByLabel('Initiative of Goblin Warrior × 2');
  await typed.fill('7');

  // The other switch leaves them alone; "Roll again" rolls both.
  await loadDice(page, false);
  await window.getByRole('switch', { name: 'Roll each monster on its own' }).click();
  await expect(window.getByText('18 hit points')).toHaveCount(2);
  await press(window, 'Roll again');
  await expect(window.getByText('3 hit points')).toHaveCount(2);
  await window.getByLabel('Initiative of Ana').fill('1');
  await press(window, 'Begin round 1');
  const goblins = page.locator('.order .row').filter({ hasText: 'Goblin Warrior' });
  await expect(goblins).toContainText(['3/3', '3/3']);

  await loadDice(page, true);
  await press(page, '+ Add to the fight');
  const join = page.getByRole('dialog', { name: 'Add to the fight' });
  await press(join, 'Add Goblin Warrior to the fight');
  await press(join, 'Into the fight');
  await expect(goblins).toHaveCount(3);
  await expect(goblins.filter({ hasText: '18/18' })).toHaveCount(1);

  // The choice stays for the next fight, and the encounter says so.
  await page.goto('./#/dm/encounters');
  await page.reload();
  await expect(page.getByText('Hit points are rolled when the fight starts.')).toBeVisible();
});

test('hit points typed over the average of the dice count, also with the switch on', async ({ page }) => {
  await page.goto('./#/dm/new');
  await page.getByLabel('Stat block').fill('Mill Ogre\nLarge Giant, CR 5\nAC 14, HP 150 (7d10+21), Speed 9 m');
  await press(page, 'Save monster');
  await expect(page).toHaveURL(/#\/dm\/monsters\/own/);
  await encounter(page, 'The mill', 'Mill Ogre', 'Goblin Warrior');
  await party(page, 'Ana');
  await press(page, 'Start the fight');
  const window = initiative(page);
  await loadDice(page, true);
  await window.getByRole('switch', { name: 'Roll hit points' }).click();
  // Both are named, and only the rolled ones look rolled.
  await expect(window.locator('.hp')).toHaveText(['150 hit points', '18 hit points']);
  await expect(window.locator('.hp.rolled')).toHaveText(['18 hit points']);
  await window.getByLabel('Initiative of Ana').fill('1');
  await press(window, 'Begin round 1');
  await expect(page.locator('.order .row').filter({ hasText: 'Mill Ogre' })).toContainText('150/150');
});
