// Loot that nobody has when a fight ends: it stays with the encounter, can still be handed out, also while an answer is
// on its way, and goes when the game master clears it. Made-up names only.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative the test types in */
import { expect, test, type Page } from '@playwright/test';
import { begin, encounter, find, go, party, press } from './dm-prepare.ts';
import { device, table } from './hand-out-table.ts';

const pile = (page: Page) => page.getByRole('region', { name: 'Loot pile' });
const rowOf = (page: Page, item: string) => pile(page).getByRole('listitem').filter({ hasText: item });

async function endFight(page: Page): Promise<void> {
  await press(page, 'End the fight');
  await press(page, 'End it');
  await expect(page.locator('.empty')).toContainText('No fight is running.');
}

test('without a sync code the loot can still be read after the fight, until it is cleared', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await encounter(page, 'The mill', 'Wolf');
  await party(page, 'Ana');
  await find(page, 'Silver key');
  await find(page, 'Bell Clapper');
  await begin(page, { Ana: 20, Wolf: 5 });
  await press(page, 'End the fight');
  await expect(page.getByRole('alert')).toContainText(
    'Still in the loot pile: Silver key, Bell Clapper. It all stays with the encounter.',
  );
  await press(page, 'End it');

  // On the Fight page, where it was, also after a reload; and on the encounter's.
  await expect(pile(page)).toContainText('Left from the fight: The mill');
  await page.reload();
  await expect(pile(page).getByRole('listitem')).toHaveText([/Silver key/, /Bell Clapper/]);
  await go(page, 'Encounters');
  await expect(pile(page).getByRole('listitem')).toHaveCount(2);

  // Fought again: the fight's own pile counts, and it doesn't lie there twice afterwards.
  await begin(page, { Ana: 20, Wolf: 5 });
  await go(page, 'Encounters');
  await expect(pile(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'To the fight' }).click();
  await endFight(page);
  await expect(pile(page).getByRole('listitem')).toHaveCount(2);

  // Deleting the encounter names it too.
  await go(page, 'Encounters');
  await press(page, 'Delete encounter');
  await expect(page.locator('.foot').getByRole('alert')).toContainText(
    'Nobody has this loot yet: Silver key, Bell Clapper.',
  );
  await page.locator('.foot').getByRole('button', { name: 'Keep' }).last().click();

  await press(page, 'Clear the pile');
  await expect(pile(page).getByRole('alert')).toContainText('Nobody has this yet: Silver key, Bell Clapper.');
  await press(pile(page), 'Keep');
  await expect(pile(page).getByRole('listitem')).toHaveCount(2);
  await press(page, 'Clear the pile');
  await press(pile(page), 'Clear the pile');
  await expect(pile(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start the fight' })).toBeFocused();
  await page.reload();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('The mill');
  await expect(pile(page)).toHaveCount(0);
});

test('a hand-out goes on past the end of the fight, and what is left is handed out afterwards', async ({ browser }) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  const bram = await device(browser, service, 'Bram');
  await mara.goto('./#/dm/encounters');
  await encounter(mara, 'The mill', 'Wolf');
  await party(mara, 'Ysolde');
  await find(mara, 'Silver key');
  await find(mara, 'Bell Clapper');
  await begin(mara, { Ysolde: 20, Wolf: 5 });

  // Out to everyone, and nobody has answered when the fight ends.
  await press(rowOf(mara, 'Silver key'), 'Hand out');
  await press(mara.getByRole('dialog'), 'Hand out');
  await expect(rowOf(mara, 'Silver key')).toContainText('Handed out · 0 of 2 answered');
  await endFight(mara);
  await expect(rowOf(mara, 'Silver key')).toContainText('Handed out · 0 of 2 answered');
  await bram.getByRole('button', { name: 'Want' }).click();
  await expect(rowOf(mara, 'Silver key')).toContainText('Handed out · 1 of 2 answered');

  // The other one goes straight to Bram, from the encounter's page.
  await go(mara, 'Encounters');
  await press(rowOf(mara, 'Bell Clapper'), 'Hand out');
  await mara.getByRole('dialog').getByRole('radio', { name: /Bram/ }).check();
  await press(mara.getByRole('dialog'), 'Hand out');
  await expect(rowOf(mara, 'Bell Clapper')).toContainText('✓ Bram gets it');
  expect(service.offers.offers.map((offer) => offer.name)).toEqual(['Silver key', 'Bell Clapper']);

  // Nothing free is left, but the key's owner isn't known: no question, it is the game master's word.
  await mara.reload();
  await expect(rowOf(mara, 'Bell Clapper')).toContainText('✓ Bram gets it');
  await press(mara, 'Clear the pile');
  await expect(pile(mara)).toHaveCount(0);
});
