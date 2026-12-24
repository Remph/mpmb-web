// The campaign file and what the browser keeps: a file that would replace something different asks first and says what,
// the monsters every campaign shares can stay, and the browser is asked to keep the data. Made-up names only.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const go = (page: Page, place: string) =>
  page
    .getByRole('navigation', { name: "The game master's places" })
    .getByRole('link', { name: place, exact: true })
    .click();

const block = (ac: string) => `Mill Shade\nMedium Undead, CR 1\nAC ${ac}, HP 20, Speed 9 m, Initiative +1`;

async function monster(page: Page, ac: string): Promise<void> {
  await page.getByLabel('Stat block').fill(block(ac));
  await page.getByRole('button', { name: 'Save monster' }).click();
  // The editor's own preview has the same heading, and the editor can still be drawn when the address has changed: only
  // the Monsters page's own panel tells that the monster is saved and open. A tab tapped before that leaves without
  // opening it, and the Monsters tab then shows another one.
  await expect(page.locator('.block-panel').getByRole('heading', { name: 'Mill Shade' })).toBeVisible();
}

async function saveFile(page: Page): Promise<string> {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save the campaign' }).click(),
  ]);
  return readFile(await file.path(), 'utf8');
}
const loadFile = (page: Page, text: string) =>
  page
    .locator('input[type=file][accept*=json]')
    .first()
    .setInputFiles({ name: 'bell-old.json', mimeType: 'application/json', buffer: Buffer.from(text) });

test('an older campaign file says what it replaces, and the monsters here can stay', async ({ page }) => {
  await page.goto('./#/dm/new');
  await monster(page, '12');
  await go(page, 'Encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  const notes = page.getByLabel('Notes');
  await notes.fill('Flour everywhere.');
  await notes.blur();
  const old = await saveFile(page);

  // The same again: nothing is different, nothing to ask.
  await loadFile(page, old);
  await expect(page.getByText('Loaded:')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // An evening later.
  await notes.fill('Flour everywhere. A trapdoor under the sacks.');
  await notes.blur();
  await go(page, 'Monsters');
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await monster(page, '15');
  await go(page, 'Encounters');
  // The Monsters tab has a file box too: before the encounter shows, the file would go into that one and be lost.
  await expect(notes).toBeVisible();

  await loadFile(page, old);
  const window = page.getByRole('dialog', { name: 'Replace what is here?' });
  // "16 December at 19:42" matches, "December" alone doesn't. Try it: https://regex101.com/?regex=from+%5Cd%2B+%5Cw%2B+at+%5Cd%5Cd%3A%5Cd%5Cd&testString=from+16+December+at+19%3A42
  await expect(window).toContainText(/from \d+ \w+ at \d\d:\d\d/);
  await expect(window.getByRole('listitem')).toHaveText(['1 encounter: New encounter']);
  await expect(window).toContainText('1 monster is different in the file: Mill Shade');
  await expect(window.getByRole('button', { name: 'Load the file' })).toBeDisabled();
  await window.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Nothing loaded: all is as it was.')).toBeVisible();
  await expect(notes).toHaveValue('Flour everywhere. A trapdoor under the sacks.');

  await loadFile(page, old);
  await window.getByRole('radio', { name: /Keep mine/ }).check();
  await window.getByRole('button', { name: 'Load the file' }).click();
  await expect(notes).toHaveValue('Flour everywhere.');
  await go(page, 'Monsters');
  await expect(page.locator('.block').first()).toContainText('15');

  await loadFile(page, old);
  await expect(window.getByRole('listitem')).toHaveCount(0);
  await window.getByRole('radio', { name: /Take the file’s/ }).check();
  await window.getByRole('button', { name: 'Load the file' }).click();
  await expect(page.locator('.block').first()).toContainText('12');
});

test('an encounter whose only monster was deleted starts no fight', async ({ page }) => {
  await page.goto('./#/dm/new');
  await monster(page, '12');
  await go(page, 'Encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('mill shade');
  await picker.getByRole('button', { name: 'Add Mill Shade' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Start the fight' })).toBeEnabled();
  await go(page, 'Monsters');
  // The encounter still drawn for a moment has a Delete button too.
  await page.locator('.block-panel').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: 'Mill Shade' })).toHaveCount(0);
  await go(page, 'Encounters');
  await expect(page.getByRole('button', { name: 'Start the fight' })).toBeDisabled();
  await expect(page.getByText('0 monsters')).toBeVisible();
});

test('the game master’s first change asks the browser to keep the data, once', async ({ page }) => {
  await page.addInitScript(`
    window.askedToKeep = 0;
    StorageManager.prototype.persisted = () => Promise.resolve(false);
    StorageManager.prototype.persist = () => Promise.resolve(++window.askedToKeep > 0);
  `);
  const asked = () => page.evaluate('window.askedToKeep');
  await page.goto('./#/dm/encounters');
  await expect(page.getByRole('button', { name: '+ New' })).toBeVisible();
  expect(await asked()).toBe(0);
  await page.getByRole('button', { name: '+ New' }).click();
  await expect.poll(asked).toBe(1);
  await page.getByLabel('Notes').fill('Flour.');
  await page.getByLabel('Notes').blur();
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page.getByRole('link', { name: /^New encounter/ })).toHaveCount(2);
  expect(await asked()).toBe(1);
});
