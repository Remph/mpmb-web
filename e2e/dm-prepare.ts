// An encounter up to its first round, for the tests of the game master's fight. Made-up names only.
import { expect, type Locator, type Page } from '@playwright/test';

export const go = (page: Page, place: string) =>
  page.locator('.top').getByRole('link', { name: place, exact: true }).click();
export const press = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true }).click();

/**
 * After "+ New": the first encounter shows before it is stored, and its address comes only then. A fight begun before
 * that isn't opened (the page counts as left). With an encounter there already, that one stays drawn for a moment even
 * after the address: then wait for something only the new one has too, as `encounter` does.
 */
export const encounterStored = (page: Page) => expect(page).toHaveURL(/#\/dm\/encounters\/enc%3A[0-9a-f-]+$/);

/** A new encounter with these monsters of the SRD, one of each. */
export async function encounter(page: Page, name: string, ...monsters: string[]): Promise<void> {
  await go(page, 'Encounters');
  await press(page, '+ New');
  await encounterStored(page);
  const box = page.getByLabel('Name', { exact: true });
  // The page of the encounter before stays until the new one is stored, and has a name too: only the new one's is picked.
  await expect(box).toBeFocused();
  await box.fill(name);
  await box.press('Tab');
  await press(page, '+ Add monsters');
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await monsters.reduce<Promise<void>>(async (before, monster) => {
    await before;
    await picker.getByLabel('Search').fill(monster);
    await press(picker, `Add ${monster}`);
  }, Promise.resolve());
  await press(picker, 'Done');
}

export async function party(page: Page, names: string): Promise<void> {
  await press(page, '+ Type a name');
  await page.getByLabel('Names, separated by commas').fill(names);
  await press(page, 'Done');
}

/** A magic item found afterwards: in the loot pile from the start. */
export async function find(page: Page, item: string): Promise<void> {
  await press(page, '+ Add treasure');
  const row = page.locator('.treasure > li').last();
  await row.getByLabel('What').fill(item);
  await row.getByLabel('What').press('Tab');
  await row.getByLabel('Where from').selectOption('');
}

/** "Begin round 1" with players' numbers left out: it asks first, and doesn't take the second tap of a double tap. */
export async function beginAnyway(page: Page): Promise<void> {
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await press(window, 'Begin round 1');
  await expect(async () => {
    await window.getByRole('button', { name: 'Begin anyway' }).click({ timeout: 1000 });
    await expect(window).toHaveCount(0, { timeout: 1000 });
  }).toPass();
}

/** Starts the open encounter's fight in this order. */
export async function begin(page: Page, order: Record<string, number>): Promise<void> {
  await press(page, 'Start the fight');
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await Object.entries(order).reduce<Promise<void>>(
    (before, [name, value]) =>
      before.then(() => window.getByLabel(`Initiative of ${name}`, { exact: true }).fill(String(value))),
    Promise.resolve(),
  );
  await press(window, 'Begin round 1');
  await page.locator('.order').waitFor();
}
