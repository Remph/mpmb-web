// The campaign file: a campaign with its name and party, an encounter with an NPC and treasure, saved on one device and
// loaded on another (a fresh browser context: no data of the app there). Made-up names only.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';

test('a campaign file brings the encounters and the party to another device', async ({ browser }) => {
  const laptop = await (await browser.newContext({ storageState: NO_GUIDE })).newPage();
  await laptop.goto('./#/dm/session');
  await laptop.getByLabel('Name', { exact: true }).fill('The Miller’s Debt');
  await laptop.getByRole('link', { name: 'Encounters' }).click();
  await laptop.getByRole('button', { name: '+ New' }).click();
  await laptop.getByLabel('Name', { exact: true }).fill('Ambush at the old mill');
  await laptop.getByLabel('Name', { exact: true }).press('Tab');
  await laptop.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = laptop.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('goblin warrior');
  await picker.getByRole('button', { name: 'Add Goblin Warrior' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await laptop.getByRole('button', { name: '+ Add an NPC' }).click();
  const npcs = laptop.getByRole('dialog', { name: 'Add an NPC' });
  await npcs.getByLabel('Search').fill('commoner');
  await npcs.getByRole('button', { name: 'Take Commoner as an NPC' }).click();
  await laptop.getByLabel('Name of the NPC').fill('Old Pim');
  await laptop.getByLabel('Name of the NPC').press('Tab');
  await laptop.getByRole('button', { name: '+ Add treasure' }).click();
  await laptop.getByLabel('What').fill('Potion of Healing');
  await laptop.getByLabel('What').press('Tab');
  await laptop.getByRole('button', { name: '+ Type a name' }).click();
  await laptop.getByLabel('Names, separated by commas').fill('Ana, Bo');
  await laptop.getByRole('button', { name: 'Done' }).click();

  const [saved] = await Promise.all([
    laptop.waitForEvent('download'),
    laptop.getByRole('button', { name: 'Save the campaign' }).click(),
  ]);
  const file = fs.readFileSync((await saved.path()) ?? '', 'utf8');

  const ipad = await (await browser.newContext({ storageState: NO_GUIDE })).newPage();
  await ipad.goto('./#/dm/encounters');
  await expect(ipad.getByText('No encounters yet')).toBeVisible();
  await ipad
    .locator('input[type=file]')
    .setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(ipad.getByText('Loaded: the campaign "The Miller’s Debt", 1 encounter.')).toBeVisible();
  // The empty campaign of a first visit made room for it.
  await ipad.getByRole('link', { name: 'Session' }).click();
  await expect(ipad.getByLabel('Campaign', { exact: true }).getByRole('option')).toHaveText(['The Miller’s Debt']);
  await ipad.getByRole('link', { name: 'Encounters' }).click();
  await ipad.getByRole('link', { name: 'Ambush at the old mill' }).click();
  await expect(ipad.getByLabel('Name of the NPC')).toHaveValue('Old Pim');
  await expect(ipad.getByLabel('What')).toHaveValue('Potion of Healing');
  await expect(ipad.getByRole('switch')).toHaveText(['Ana', 'Bo']);

  // Loaded again while that encounter is open, from a file where it has another name: the open fields show the
  // file's name, not the one typed before (which the next blur would have written back).
  const renamed = file.replace('Ambush at the old mill', 'Ambush at the burnt mill');
  await ipad
    .locator('input[type=file]')
    .setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(renamed) });
  const window = ipad.getByRole('dialog', { name: 'Replace what is here?' });
  await expect(window.getByRole('listitem')).toHaveText(['1 encounter: Ambush at the old mill']);
  await window.getByRole('button', { name: 'Load the file' }).click();
  await expect(ipad.getByLabel('Name', { exact: true })).toHaveValue('Ambush at the burnt mill');
});

test('a name typed while a file is still being read does not undo what the file brings', async ({ page }) => {
  await page.goto('./#/dm/session');
  await page.getByLabel('Name', { exact: true }).fill('The Night Mail');
  await expect(page.getByLabel('Campaign', { exact: true }).locator('option:checked')).toHaveText('The Night Mail');
  // A slow drive: the file's text comes only when the test says so.
  await page.evaluate(`{
    const read = File.prototype.text;
    const wait = new Promise((resolve) => (window.letRead = resolve));
    File.prototype.text = function () { return wait.then(() => read.call(this)); };
  }`);
  const campaign = {
    id: 'camp:bell',
    name: 'The Drowned Bell',
    party: ['Mira'],
    start: 'all',
    created: '2026-12-01T18:00:00.000Z',
  };
  const file = JSON.stringify({ format: 'mpmb-web-dm', version: 3, campaign, monsters: [], encounters: [] });
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await page.getByLabel('Name', { exact: true }).press('End');
  await page.keyboard.type(' again');
  await page.evaluate('window.letRead()');

  await expect(page.getByText('Loaded: the campaign "The Drowned Bell"')).toBeVisible();
  const options = page.getByLabel('Campaign', { exact: true }).getByRole('option');
  await expect(options).toHaveText(['The Drowned Bell', 'The Night Mail again']);
  await page.reload();
  await expect(options).toHaveText(['The Drowned Bell', 'The Night Mail again']);
});
