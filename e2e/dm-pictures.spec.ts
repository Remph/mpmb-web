// Pictures in the game master's area: an icon by name and kind for everyone, another icon or a picture from the device in
// its place, shown in the fight and the loot, kept over a reload, in the campaign file, and gone with "usual icon".
/* eslint-disable ts-patterns/no-magic-numbers -- sizes and counts of the invented scene */
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { beginAnyway } from './dm-prepare.ts';

/** A tall picture, drawn here: red above, blue below. */
async function tallPicture(page: Page): Promise<Buffer> {
  const data = await page.evaluate(`(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 900;
    const context = canvas.getContext('2d');
    context.fillStyle = 'red';
    context.fillRect(0, 0, 300, 450);
    context.fillStyle = 'blue';
    context.fillRect(0, 450, 300, 450);
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  return Buffer.from(data as string, 'base64');
}

const picker = (page: Page) => page.getByRole('dialog', { name: /^Picture for/ });
const editor = (page: Page) => page.locator('.editor');

/** An encounter with a giant crab, a commoner as the escorted "Old Pim", and a potion found afterwards. */
async function prepare(page: Page): Promise<void> {
  await page.goto('./#/dm/encounters');
  await page.getByRole('button', { name: '+ New' }).click();
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const monsters = page.getByRole('dialog', { name: 'Add monsters' });
  await monsters.getByLabel('Search').fill('Giant Crab');
  await monsters.getByRole('button', { name: 'Add Giant Crab', exact: true }).click();
  await monsters.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Add an NPC' }).click();
  const npcs = page.getByRole('dialog', { name: 'Add an NPC' });
  await npcs.getByLabel('Search').fill('Commoner');
  await npcs.getByRole('button', { name: 'Take Commoner as an NPC' }).click();
  await page.getByLabel('Name of the NPC').fill('Old Pim');
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ana');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Add treasure' }).click();
  await page.getByLabel('What', { exact: true }).fill('Potion of Healing');
  await page.getByLabel('Where from').selectOption('Found afterwards');
}

test('everyone has an icon until the game master gives them a picture', async ({ page }) => {
  await prepare(page);
  // The potion's usual icon follows the name just typed; another one is found by a word and marked.
  await page.getByRole('button', { name: 'Change picture: Potion of Healing' }).click();
  await expect(picker(page).getByRole('button', { name: 'Potion', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await picker(page).getByLabel('Or pick an icon').fill('diamond');
  await picker(page).getByRole('button', { name: 'Diamond' }).click();
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Change picture: Potion of Healing' })).toBeFocused();

  // A file that is no picture says so and changes nothing; a real one is made small, from its upper part.
  await page.getByRole('button', { name: 'Change picture: Old Pim' }).click();
  const input = picker(page).locator('input[type=file]');
  await input.setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('no picture') });
  await expect(picker(page).getByRole('alert')).toContainText("can't read that as a picture");
  await input.setInputFiles({ name: 'pim.png', mimeType: 'image/png', buffer: await tallPicture(page) });
  await expect(picker(page).locator('img')).toHaveAttribute('src', /^data:image\/webp;base64,/);
  await expect(picker(page).getByRole('alert')).toHaveCount(0);
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  const pim = editor(page).locator('.npcs img');
  await expect(pim).toHaveJSProperty('naturalWidth', 256);
  await expect(pim).toHaveJSProperty('naturalHeight', 256);

  // The crab's goes with the crab; closing the window without "Use this one" changes nothing.
  await page.getByRole('button', { name: 'Change picture: Giant Crab' }).click();
  await picker(page).getByRole('button', { name: 'Kraken', exact: true }).click();
  await picker(page).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Change picture: Giant Crab' }).click();
  await expect(picker(page).getByRole('button', { name: 'Crab', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await picker(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'crab.png', mimeType: 'image/png', buffer: await tallPicture(page) });
  await expect(picker(page).locator('img')).toHaveCount(1);
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  await expect(picker(page)).toHaveCount(0);

  // In the fight: the player's letter, the pictures in the order, on the stat block and in the loot; after a reload too.
  await page.getByRole('button', { name: 'Start the fight' }).click();
  await beginAnyway(page);
  // The fight screen opens only once the fight is stored: a reload before that comes back to the encounter.
  await expect(page).toHaveURL(/#\/dm\/fight$/);
  await page.reload();
  const row = (name: string) => page.locator('.order .row').filter({ hasText: name });
  await expect(row('Ana').locator('.letter')).toHaveText('A');
  await expect(row('Giant Crab').locator('img')).toHaveCount(1);
  await expect(row('Old Pim').locator('img')).toHaveCount(1);
  await expect(page.locator('.main .face img')).toHaveCount(1);
  await expect(page.locator('.party li').filter({ hasText: 'Potion of Healing' }).locator('svg')).toHaveCount(1);
});

test('a monster keeps its picture in the list, a copy and the campaign file, until it goes back', async ({ page }) => {
  await page.goto('./#/dm/monsters/srd%3Awolf');
  await page.getByRole('button', { name: 'Change picture', exact: true }).click();
  await picker(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'wolf.png', mimeType: 'image/png', buffer: await tallPicture(page) });
  await expect(picker(page).locator('img')).toHaveCount(1);
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  await expect(page.locator('.block .face img')).toHaveCount(1);

  // A copy begins with it; the copy's own change leaves the wolf alone.
  await page.getByRole('link', { name: 'Copy and change' }).click();
  await expect(page.locator('.preview .face img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page).toHaveURL(/#\/dm\/monsters\/own/);
  await expect(page.locator('.block .face img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Change picture', exact: true }).click();
  await picker(page).getByRole('button', { name: 'Back to the usual icon' }).click();
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  await expect(page.locator('.block .face img')).toHaveCount(0);

  // The file carries the wolf's picture to a browser that has none.
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save the campaign' }).click();
  const file = await (await saving).path();
  expect(await readFile(file, 'utf8')).toContain('"srd:wolf": "data:image/webp;base64,');
  await page.goto('./#/dm/monsters/srd%3Awolf');
  // The copy is still drawn for a moment, with the same button: only the wolf has a picture here.
  await expect(page.locator('.block .face img')).toHaveCount(1);
  await page.getByRole('button', { name: 'Change picture', exact: true }).click();
  await picker(page).getByRole('button', { name: 'Back to the usual icon' }).click();
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  await expect(page.locator('.block .face img')).toHaveCount(0);
  await page.locator('input[type=file][accept*=json]').first().setInputFiles(file);
  await expect(page.locator('.block .face img')).toHaveCount(1);
});

test('a photo still being read gives way to a later choice, and "Use this one" waits for it', async ({ page }) => {
  await prepare(page);
  const photo = { name: 'pim.png', mimeType: 'image/png', buffer: await tallPicture(page) };
  // Every photo is read only when told to, like a large one on a slow tablet; photosRead counts the ones long done.
  await page.evaluate(`(() => {
    const read = window.createImageBitmap.bind(window);
    window.photosRead = 0;
    window.createImageBitmap = async (file) => {
      await new Promise((resolve) => (window.readPhoto = resolve));
      window.readPhoto = null;
      setTimeout(() => (window.photosRead += 1), 500);
      return read(file);
    };
  })()`);
  const give = async () => {
    await picker(page).locator('input[type=file]').setInputFiles(photo);
    await page.waitForFunction('window.readPhoto');
  };

  await page.getByRole('button', { name: 'Change picture: Old Pim' }).click();
  await give();
  await picker(page).getByRole('button', { name: 'Use this one' }).click();
  await expect(picker(page)).toHaveCount(1);
  await page.evaluate('window.readPhoto()');
  await expect(picker(page)).toHaveCount(0);
  await expect(editor(page).locator('.npcs img')).toHaveCount(1);

  await page.getByRole('button', { name: 'Change picture: Giant Crab' }).click();
  await give();
  const kraken = picker(page).getByRole('button', { name: 'Kraken', exact: true });
  await kraken.click();
  await page.evaluate('window.readPhoto()');
  await page.waitForFunction('window.photosRead === 2');
  await expect(kraken).toHaveAttribute('aria-pressed', 'true');
  await expect(picker(page).locator('img')).toHaveCount(0);
});

test('the picture window left with Back does not open by itself later', async ({ page }) => {
  await page.goto('./#/dm/monsters/srd%3Arat');
  const name = page.locator('.block h2');
  await expect(name).toHaveText('Rat');
  await page.goto('./#/dm/monsters/srd%3Awolf');
  await expect(name).toHaveText('Wolf');
  await page.getByRole('button', { name: 'Change picture', exact: true }).click();
  await expect(picker(page)).toHaveCount(1);
  await page.goBack();
  await expect(name).toHaveText('Rat');
  await expect(picker(page)).toHaveCount(0);
  await page.goForward();
  await expect(name).toHaveText('Wolf');
  await expect(picker(page)).toHaveCount(0);
});
