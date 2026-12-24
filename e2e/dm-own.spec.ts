// The game master's own monsters: one pasted as a stat block, changed in the form, kept over a reload,
// saved to a file, deleted and loaded back; and an SRD monster copied to change it. Mother Grist is invented.
/* eslint-disable ts-patterns/no-magic-numbers -- counts of rows and entries the test expects */
import fs from 'node:fs';
import { expect, test } from '@playwright/test';

const GRIST = [
  'Mother Grist',
  'Large Fey, CR 9',
  'AC 16, HP 220 (21d10+84), Speed 9 m, Initiative +3',
  'STR 18 DEX 14 CON 18 INT 13 WIS 16 CHA 16',
  'Saving Throws Con +8, Wis +7',
  'Senses darkvision 18 m',
  'Smells of flour and old rain',
  '',
  'Actions',
  'Claw. +8 to hit, reach 1.5 m. Hit: 15 slashing damage.',
  'Hex. +7 to hit, range 18 m. Hit: 13 necrotic damage and a curse (d4):',
  '1  Curdle. DC 15 Constitution save or Poisoned.',
  '2  Clog. DC 15 Strength save or Restrained.',
  '',
  'Lair Actions',
].join('\n');

/**
 * The address of a new monster. Matches "#/dm/new"; doesn't match "#/dm/new/srd%3Awolf".
 * Try it: https://regex101.com/?regex=%23%5C%2Fdm%5C%2Fnew%24&testString=%23%2Fdm%2Fnew
 */
const NEW_URL = /#\/dm\/new$/;
/**
 * An own monster's address. Matches "#/dm/monsters/own%3A0b6f2c1e-8d4a"; doesn't match "#/dm/monsters/srd%3Awolf".
 * Try it: https://regex101.com/?regex=%23%5C%2Fdm%5C%2Fmonsters%5C%2Fown%253A%5B0-9a-f-%5D%2B%24&testString=%23%2Fdm%2Fmonsters%2Fown%253A0b6f2c1e-8d4a
 */
const OWN_URL = /#\/dm\/monsters\/own%3A[0-9a-f-]+$/;
/**
 * Mother Grist's row. Matches "Mother Grist Large Fey"; doesn't match "Wolf".
 * Try it: https://regex101.com/?regex=Mother%20Grist&testString=Mother%20Grist%20Large%20Fey
 */
const GRIST_ROW = /Mother Grist/;
/**
 * A change's address. Matches "#/dm/monsters/own%3Ax/edit"; doesn't match "#/dm/monsters/own%3Ax".
 * Try it: https://regex101.com/?regex=%5C%2Fedit%24&testString=%23%2Fdm%2Fmonsters%2Fown%253Ax%2Fedit
 */
const EDIT_URL = /\/edit$/;
/**
 * The file's name by the date. Matches "mpmb-web-campaign-2026-12-09.json"; doesn't match "campaign.json".
 * Try it: https://regex101.com/?regex=%5Empmb-web-campaign-%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%5C.json%24&testString=mpmb-web-campaign-2026-12-09.json
 */
const FILE_NAME = /^mpmb-web-campaign-\d{4}-\d{2}-\d{2}\.json$/;
/**
 * The monster list's address. Matches "#/dm/monsters"; doesn't match "#/dm/new".
 * Try it: https://regex101.com/?regex=%23%5C%2Fdm%5C%2Fmonsters%24&testString=%23%2Fdm%2Fmonsters
 */
const LIST_URL = /#\/dm\/monsters$/;
/**
 * The Wolf's row (not Dire Wolf's). Matches "Wolf Medium Beast"; doesn't match "Dire Wolf".
 * Try it: https://regex101.com/?regex=%5EWolf&testString=Wolf%20Medium%20Beast
 */
const WOLF_ROW = /^Wolf/;
/**
 * A copy of the Wolf's address. Matches "#/dm/new/srd%3Awolf"; doesn't match "#/dm/new".
 * Try it: https://regex101.com/?regex=%23%5C%2Fdm%5C%2Fnew%5C%2Fsrd%253Awolf%24&testString=%23%2Fdm%2Fnew%2Fsrd%253Awolf
 */
const COPY_URL = /#\/dm\/new\/srd%3Awolf$/;
/**
 * The Wolf's speed in metres, with any space. Matches "Speed 12 m"; doesn't match "Speed 40 ft".
 * Try it: https://regex101.com/?regex=Speed%2012%5Cs%2Bm&testString=Speed%2012%20m
 */
const SPEED_M = /Speed 12\s+m/;

test('the game master pastes a monster, changes it in the form, keeps it in a file and copies an SRD one', async ({
  page,
}) => {
  await page.goto('./#/dm/monsters');
  await page.getByRole('link', { name: '+ New monster' }).click();
  await expect(page).toHaveURL(NEW_URL);
  await page.getByLabel('Stat block').fill(GRIST);

  // What was understood, and the block as a fight shows it.
  const report = page.locator('.report');
  await expect(report).toContainText('Mother Grist · 1 box · 2 entries');
  await expect(report).toContainText('Left out: "Lair Actions" is empty.');
  await expect(report).toContainText('Kept in the last line: Smells of flour and old rain');
  const block = page.locator('.block');
  await expect(block.getByRole('heading', { name: 'Mother Grist' })).toBeVisible();
  await expect(block.locator('.row')).toHaveCount(2);
  await expect(block.locator('.row').first()).toContainText('Curdle.');

  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page).toHaveURL(OWN_URL);
  const list = page.locator('.list');
  await expect(list.getByRole('link')).toHaveCount(332);
  await expect(list.getByRole('link', { name: GRIST_ROW })).toContainText('yours');

  // Changed in the form: the text box's monster is there, a new entry joins.
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.getByLabel('Name', { exact: true }).first()).toHaveValue('Mother Grist');
  await page.getByLabel('Armour class').fill('17');
  await page.getByRole('button', { name: '+ Add an entry' }).click();
  await page.getByLabel('Name', { exact: true }).last().fill('Shriek');
  await page.getByLabel('Text', { exact: true }).last().fill('DC 15 Wisdom save or Frightened.');
  await expect(page.locator('.block .tile.ac')).toContainText('17');
  await page.getByRole('button', { name: 'Save monster' }).click();
  // The form's own preview shows the same block: only the address tells that it is saved.
  await expect(page).toHaveURL(OWN_URL);
  await expect(page.locator('.block .tile.ac')).toContainText('17');
  await expect(page.locator('.block .entry', { hasText: 'Shriek.' }).locator('.cond')).toHaveText('Frightened');

  // Kept over a reload; no other monster's block flashes up while the own ones are still being read.
  // As a string: this file has no page types.
  await page.addInitScript(`
    window.seenBlocks = [];
    new MutationObserver(() => {
      const name = document.querySelector('.block h2')?.textContent;
      if (name && window.seenBlocks.at(-1) !== name) window.seenBlocks.push(name);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  `);
  await page.reload();
  await expect(page.locator('.block').getByRole('heading', { name: 'Mother Grist' })).toBeVisible();
  expect(await page.evaluate('window.seenBlocks')).toEqual(['Mother Grist']);

  // Saved to a file, deleted after asking, loaded back.
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save the campaign' }).click(),
  ]);
  expect(saved.suggestedFilename()).toMatch(FILE_NAME);
  const file = fs.readFileSync((await saved.path()) ?? '', 'utf8');
  await page.locator('.block-acts').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Delete Mother Grist for good?')).toBeVisible();
  await page.locator('.confirm').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(LIST_URL);
  await expect(list.getByRole('link')).toHaveCount(331);
  await page
    .locator('input[type=file]:not([multiple])')
    .setInputFiles({ name: 'monsters.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(page.getByText('Loaded: 1 monster.')).toBeVisible();
  await expect(list.getByRole('link')).toHaveCount(1);

  // An SRD monster copied: it starts in metres, as the game master reads it, and is saved as a new one of their own.
  await page.getByLabel('Which monsters').selectOption('');
  await list.getByRole('link', { name: WOLF_ROW }).click();
  await page.getByRole('link', { name: 'Copy and change' }).click();
  await expect(page).toHaveURL(COPY_URL);
  await expect(page.getByLabel('Stat block')).toHaveValue(SPEED_M);
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(list.getByRole('link', { name: WOLF_ROW })).toHaveCount(2);
});

test('a monster needs a name', async ({ page }) => {
  await page.goto('./#/dm/new');
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page.getByRole('alert')).toHaveText('A monster needs a name: the first line, or the Name field.');
  await expect(page).toHaveURL(NEW_URL);
});

test('a monster pasted in feet shows in metres when metres are picked, like the SRD ones', async ({ page }) => {
  await page.goto('./#/dm/new');
  await page
    .getByLabel('Stat block')
    .fill('Pond Lurker\nSpeed 20 ft., swim 40 ft.\n\nActions\nBite. +3 to hit, reach 5 ft. Hit: 4 piercing damage.');
  const block = page.locator('.block');
  await expect(block).toContainText('6 m, swim 12 m');
  await expect(block).toContainText('reach 1.5 m');
  await page.getByRole('button', { name: 'Imperial' }).click();
  await expect(block).toContainText('reach 5 ft.');
});

test('a monster comes in from a Foundry export, with its numbers worked out', async ({ page }) => {
  // An invented creature in the shape of Foundry's dnd5e "Export Data" file (CR 1/4: proficiency +2).
  const actor = {
    _id: 'sackActor0000000',
    name: 'Flour Sack Mimic',
    type: 'npc',
    system: {
      abilities: {
        str: { value: 14 },
        dex: { value: 8 },
        con: { value: 12 },
        int: { value: 3 },
        wis: { value: 10 },
        cha: { value: 5 },
      },
      attributes: { ac: { flat: 12, calc: 'natural' }, hp: { max: 11, formula: '2d8 + 2' }, movement: { walk: '10' } },
      details: { cr: 0.25, type: { value: 'monstrosity' } },
      traits: { size: 'sm' },
    },
    items: [
      {
        _id: 'biteItem00000000',
        name: 'Bite',
        type: 'weapon',
        system: {
          description: { value: '<p>[[/attack extended]]. [[/damage average extended]].</p>' },
          damage: { base: { number: 1, denomination: 6, types: ['piercing'] } },
          activities: {
            x: {
              _id: 'x',
              type: 'attack',
              activation: { type: 'action' },
              attack: { type: { value: 'melee' } },
              damage: { includeBase: true, parts: [] },
            },
          },
        },
      },
    ],
  };
  await page.goto('./#/dm/monsters');
  // Until the app has opened its storage the start page shows, and its PDF import is a file input that takes several
  // files too: on a slow runner the file went there and the monster never came in.
  // So wait for the monster list's own button, and pick the input inside the list.
  await expect(page.getByRole('button', { name: 'From Foundry' })).toBeVisible();
  await page.locator('.library input[type=file][multiple]').setInputFiles({
    name: 'fvtt-Actor-flour-sack-mimic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(actor)),
  });
  await expect(page.getByText('Brought in from Foundry: Flour Sack Mimic.')).toBeVisible();
  const block = page.locator('.block');
  await expect(block.getByRole('heading', { name: 'Flour Sack Mimic' })).toBeVisible();
  await expect(block.locator('.tile.ac')).toContainText('12');
  await expect(block.locator('.entry', { hasText: 'Bite.' })).toContainText('Melee Attack Roll: +4, reach 1.5 m');
});

test('leaving a monster that is not saved asks first, by Cancel, the top bar and the browser’s Back', async ({
  page,
}) => {
  await page.goto('./#/dm/monsters');
  await page.getByRole('link', { name: '+ New monster' }).click();
  const box = page.getByLabel('Stat block');
  const ask = page.getByRole('dialog', { name: 'Not saved yet' });
  // Nothing typed: no question.
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(LIST_URL);
  await page.getByRole('link', { name: '+ New monster' }).click();
  await box.fill(GRIST);
  await page.getByRole('link', { name: 'Cancel' }).click();
  await ask.getByRole('button', { name: 'Keep editing' }).last().click();
  await expect(page).toHaveURL(NEW_URL);
  await expect(box).toHaveValue(GRIST);
  await page.goBack();
  await expect(ask).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  // In the form too, where the text box is gone.
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await page.getByRole('link', { name: 'Encounters' }).click();
  await ask.getByRole('button', { name: 'Throw it away' }).click();
  await expect(page.getByRole('button', { name: '+ New' })).toBeVisible();
  await expect(page).toHaveURL('./#/dm/encounters');

  // Saved, it goes on without a question; opened to change it and left as it was, too.
  await page.goto('./#/dm/new');
  await box.fill(GRIST);
  await page.getByRole('button', { name: 'Save monster' }).click();
  await expect(page).toHaveURL(OWN_URL);
  await page.getByRole('link', { name: 'Change', exact: true }).click();
  await expect(page).toHaveURL(EDIT_URL);
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(OWN_URL);
  await expect(ask).toHaveCount(0);

  // Off to somewhere else while the save still runs: once it is done, the page goes there by itself.
  await page.goto('./#/dm/new');
  await box.fill(GRIST);
  await page.evaluate(`
    [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Save monster').click();
    location.hash = '#/dm/encounters';
  `);
  await expect(page.getByRole('button', { name: '+ New' })).toBeVisible();
  await expect(ask).toHaveCount(0);
});

test('a campaign file that can’t be read says so, and can be picked again', async ({ page }) => {
  // As when a memory stick is pulled out between picking the file and reading it: the first read fails.
  await page.addInitScript(`{
    const read = File.prototype.text;
    let first = true;
    File.prototype.text = function () {
      if (!first) return read.call(this);
      first = false;
      return Promise.reject(new DOMException('gone', 'NotFoundError'));
    };
  }`);
  await page.goto('./#/dm/monsters');
  const file = JSON.stringify({ format: 'mpmb-web-dm', version: 2, monsters: [], encounters: [], party: ['Ysolde'] });
  const pick = () =>
    page
      .locator('.files input[type=file]')
      .first()
      .setInputFiles({ name: 'campaign.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await pick();
  const note = page.locator('.note[role=status]');
  await expect(note).toHaveText("The file can't be read. Is it still where you picked it?");
  expect(await page.locator('.files input[type=file]').first().inputValue()).toBe('');
  await pick();
  await expect(note).toContainText('Ysolde');
});
