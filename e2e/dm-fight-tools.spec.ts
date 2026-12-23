// A fight's helpers: dots for limited uses in the stat block (found in its own words, each creature its own, legendary
// actions back on its turn, a d6 for what recharges), and terrain that reminds the game master on its initiative count.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative counts, rounds and dots the test taps */
import { expect, test, type Locator, type Page } from '@playwright/test';

/** An encounter with these monsters (as the search finds them) and the players Ana and Bo; its page is open. */
async function prepare(page: Page, monsters: string[]): Promise<void> {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page.getByRole('button', { name: '+ Add monsters' })).toBeVisible();
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await monsters.reduce<Promise<void>>(
    (before, name) =>
      before
        .then(() => picker.getByLabel('Search').fill(name))
        .then(() => picker.getByRole('button', { name: `Add ${name}`, exact: true }).click()),
    Promise.resolve(),
  );
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ana, Bo');
  await page.getByRole('button', { name: 'Done' }).click();
}

async function begin(page: Page, initiative: Record<string, string>): Promise<void> {
  await page.getByRole('button', { name: 'Start the fight' }).click();
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await Object.entries(initiative).reduce<Promise<void>>(
    (before, [name, value]) => before.then(() => window.getByLabel(`Initiative of ${name}`).fill(value)),
    Promise.resolve(),
  );
  await window.getByRole('button', { name: 'Begin round 1' }).click();
}

const next = (page: Page, name: string) => page.getByRole('button', { name: `Next turn: ${name}` }).click();
const dots = (page: Page, name: string): Locator => page.getByRole('group', { name: new RegExp(`^${name}:`) });
const used = (page: Page, name: string): Locator => dots(page, name).locator('[aria-pressed="true"]');

/** The next d6 of the page shows this. */
const loadD6 = (page: Page, roll: number) =>
  page.evaluate((value) => {
    Math.random = () => (value - 0.5) / 6;
  }, roll);

/** A tap as on an iPad: the cursor stays in the box it was in. */
const tapOnly = (button: Locator) => button.evaluate((element: { click: () => void }) => element.click());

test('limited uses are dots: each creature its own, legendary actions back on its turn, a d6 for a recharge', async ({
  page,
}) => {
  await prepare(page, ['Adult Black Dragon', 'Wolf']);
  await begin(page, { Ana: '20', 'Adult Black Dragon': '15', Wolf: '10', Bo: '5' });

  // On Ana's turn the block is the dragon's already: its legendary actions come between the others' turns.
  await expect(page.locator('.main h2')).toHaveText('Adult Black Dragon');
  await expect(dots(page, 'Legendary actions').getByRole('button')).toHaveCount(3);
  await dots(page, 'Legendary actions').getByRole('button').first().click();
  await expect(used(page, 'Legendary actions')).toHaveCount(1);
  // Three a day, the fourth only in its lair: hollow at first.
  await expect(dots(page, 'Legendary Resistance').getByRole('button')).toHaveCount(4);
  await expect(used(page, 'Legendary Resistance')).toHaveCount(1);
  // The spells of "1/Day Each" count one by one.
  await dots(page, 'Vitriolic Sphere').getByRole('button').click();
  await expect(used(page, 'Vitriolic Sphere')).toHaveCount(1);
  await expect(used(page, 'Speak with Dead')).toHaveCount(0);

  // Its turn: the legendary actions are back, the spell isn't. The breath is used and has to be rolled for.
  await next(page, 'Adult Black Dragon');
  await expect(used(page, 'Legendary actions')).toHaveCount(0);
  await expect(used(page, 'Vitriolic Sphere')).toHaveCount(1);
  const roll = page.getByRole('button', { name: 'Roll 5–6 for Acid Breath' });
  await expect(roll).toHaveCount(0);
  await dots(page, 'Acid Breath').getByRole('button').click();
  await loadD6(page, 4);
  await roll.click();
  await expect(page.locator('.rolled')).toHaveText('Rolled 4');
  await expect(used(page, 'Acid Breath')).toHaveCount(1);
  await page.reload();
  await expect(used(page, 'Acid Breath')).toHaveCount(1);
  await expect(page.locator('.rolled')).toHaveText('');
  await loadD6(page, 5);
  await roll.click();
  await expect(page.locator('.rolled')).toHaveText('Rolled 5: back');
  await expect(used(page, 'Acid Breath')).toHaveCount(0);
  await expect(roll).toHaveCount(0);

  // "Back" takes the refill back, not what was tapped by hand.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(used(page, 'Legendary actions')).toHaveCount(1);
  await expect(used(page, 'Vitriolic Sphere')).toHaveCount(1);

  // Outside a fight a stat block has none.
  await page.goto('./#/dm/monsters/srd%3Aadult-black-dragon');
  await expect(page.locator('.block h2')).toHaveText('Adult Black Dragon');
  await expect(page.locator('.block .dot')).toHaveCount(0);
  await expect(page.locator('.block .legendary h3')).toContainText('3 a round');
});

test('a pasted monster has its dots: spells that share their uses, boxes of its own with one name', async ({
  page,
}) => {
  await page.goto('./#/dm/monsters');
  await page.getByRole('button', { name: '+ New monster' }).click();
  await page
    .locator('textarea')
    .first()
    .fill(
      [
        'Fog Seer\nMedium Humanoid, CR 5\nAC 14, HP 60 (8d8+24), Speed 9 m, Initiative +2',
        'Traits\nInnate Spellcasting. It casts these spells.\n2/Day: *Fly*, Light, Fog Cloud',
        'Phase One\nNova (1/Day). 10 (3d6) fire damage.',
        'Phase Two\nNova (1/Day). 20 (6d6) fire damage.',
      ].join('\n\n'),
    );
  await page.getByRole('button', { name: 'Save monster' }).click();
  await prepare(page, ['Fog Seer']);
  await begin(page, { Ana: '20', 'Fog Seer': '15', Bo: '5' });

  await expect(dots(page, '2/day').getByRole('button')).toHaveCount(2);
  await expect(page.locator('.spell')).toHaveText(['Fly,', 'Light,', 'Fog Cloud']);
  await dots(page, 'Nova').first().getByRole('button').click();
  await expect(used(page, 'Nova')).toHaveCount(1);
});

test('terrain comes up on its count, takes no turn, and stays until it is done', async ({ page }) => {
  await prepare(page, ['Wolf']);
  await page.getByRole('button', { name: '+ Add terrain' }).click();
  const terrain = page.getByRole('region', { name: 'Terrain' });
  await terrain.getByLabel('What', { exact: true }).fill('Rising water');
  await terrain.getByLabel('Initiative').fill('12');
  await terrain.getByLabel('What happens').fill('DC 13 Strength save or Prone.');
  await page.getByRole('button', { name: '+ Add terrain' }).click();
  const stones = terrain.getByRole('listitem').nth(1);
  await stones.getByLabel('What', { exact: true }).fill('Falling stones');
  await stones.getByLabel('Initiative').fill('1');
  await stones.getByLabel('When').selectOption('from');
  await stones.getByRole('textbox', { name: 'Round' }).fill('2');
  await stones.getByRole('textbox', { name: 'Round' }).press('Tab');
  await page.reload();
  await expect(stones.getByRole('textbox', { name: 'Round' })).toHaveValue('2');
  await expect(terrain.getByLabel('What happens').first()).toHaveValue('DC 13 Strength save or Prone.');

  await begin(page, { Ana: '20', Wolf: '12', Bo: '5' });
  const lines = page.locator('.order li');
  await expect(lines).toHaveCount(5);
  await expect(lines.nth(2)).toContainText('Rising water');
  await expect(lines.nth(4)).toContainText('Falling stones from round 2');
  const reminder = page.locator('.reminders section');
  await expect(reminder).toHaveCount(0);

  // After the wolf, who has the same count, and with Bo's turn: no turn of its own.
  await next(page, 'Wolf');
  await expect(reminder).toHaveCount(0);
  await next(page, 'Bo');
  await expect(reminder.getByRole('heading')).toHaveText('Rising water');
  await expect(reminder).toContainText('Terrain, initiative 12, every round');
  await expect(page.locator('.turnof b')).toHaveText('3 of 3');

  // Still there while another block is looked at, after a reload, and gone with "Back".
  await page.locator('.order .row').filter({ hasText: 'Wolf' }).click();
  await expect(reminder).toHaveCount(1);
  await page.reload();
  await expect(reminder).toHaveCount(1);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(reminder).toHaveCount(0);
  await next(page, 'Bo');
  await page.getByRole('button', { name: 'Done: Rising water' }).click();
  await expect(reminder).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next turn: Ana' })).toBeFocused();

  // The stones wait for round 2 and end it; the water, not done yet, stands beside them.
  await ['Ana', 'Wolf', 'Bo'].reduce<Promise<void>>(
    (before, name) => before.then(() => next(page, name)),
    Promise.resolve(),
  );
  await expect(reminder.getByRole('heading')).toHaveText(['Rising water']);
  await next(page, 'Ana');
  await expect(reminder.getByRole('heading')).toHaveText(['Rising water', 'Falling stones']);
});

test('a row taken out while the cursor is still in it stays out, and the fight has the text just typed', async ({
  page,
}) => {
  await prepare(page, ['Wolf']);
  await page.getByRole('button', { name: '+ Add terrain' }).click();
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByRole('button', { name: '+ Add an NPC' }).click();
  const picker = page.getByRole('dialog', { name: 'Add an NPC' });
  await picker.getByLabel('Search').fill('Commoner');
  await picker.getByRole('button', { name: 'Take Commoner as an NPC' }).click();

  await page.getByLabel('Name of the NPC').fill('Old Pim');
  await tapOnly(page.locator('.npcs .x'));
  await expect(page.getByLabel('Name of the NPC')).toHaveCount(0);
  await page.getByRole('region', { name: 'Treasure' }).getByLabel('What').fill('Ring');
  await tapOnly(page.locator('.treasure .x'));
  await expect(page.locator('.treasure li')).toHaveCount(0);
  const terrain = page.getByRole('region', { name: 'Terrain' });
  await terrain.getByLabel('What', { exact: true }).fill('Fog');
  await tapOnly(terrain.getByRole('button', { name: /^Remove/ }));
  await expect(terrain.getByRole('listitem')).toHaveCount(0);

  await page.getByRole('button', { name: '+ Add terrain' }).click();
  await terrain.getByLabel('What', { exact: true }).fill('Wind');
  // The number is the box the cursor stays in.
  await terrain.getByLabel('Initiative').fill('7');
  await tapOnly(page.getByRole('button', { name: 'Start the fight' }));
  await page.getByRole('dialog', { name: 'Initiative' }).getByRole('button', { name: 'Begin round 1' }).click();
  await expect(page.locator('.order .terrain')).toHaveText(/7.*Wind/s);
});
