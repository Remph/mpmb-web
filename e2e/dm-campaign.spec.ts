// The campaign file (M19, PR 1.5): an encounter with an NPC and treasure, and the party, saved on one device and
// loaded on another (a fresh browser context: no data of the app there). Made-up names only.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { NO_GUIDE } from './no-guide.ts';

test('a campaign file brings the encounters and the party to another device', async ({ browser }) => {
  const laptop = await (await browser.newContext({ storageState: NO_GUIDE })).newPage();
  await laptop.goto('./#/dm/encounters');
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
  await laptop.getByRole('button', { name: 'Change' }).click();
  await laptop.getByLabel('Players, separated by commas').fill('Ana, Bo');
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
  await expect(ipad.getByText('Loaded: 1 encounter, the party (Ana, Bo).')).toBeVisible();
  await ipad.getByRole('link', { name: 'Ambush at the old mill' }).click();
  await expect(ipad.getByLabel('Name of the NPC')).toHaveValue('Old Pim');
  await expect(ipad.getByLabel('What')).toHaveValue('Potion of Healing');
  await expect(ipad.locator('.party-names')).toHaveText('Ana, Bo');

  // Loaded again while that encounter is open, from a file where it has another name: the open fields show the
  // file's name, not the one typed before (which the next blur would have written back).
  const renamed = file.replace('Ambush at the old mill', 'Ambush at the burnt mill');
  await ipad
    .locator('input[type=file]')
    .setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(renamed) });
  await expect(ipad.getByLabel('Name', { exact: true })).toHaveValue('Ambush at the burnt mill');
});
