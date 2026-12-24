// Magic items of the game master's add-on scripts, handed out to devices that don't have the script: their rarity and
// text go along. The script is made up for the test (no game content).
import { expect, test, type Page } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';
import { device, encounterWithGoblin, fightWithLoot, startFight, table } from './hand-out-table.ts';

/** Starting the engine for the list takes a while in a fresh browser on a slow machine. */
const READING = 60_000;

const SCRIPT = `var iFileName = "Testing gear.js";
RequiredSheetVersion("24.0.0");
SourceList["HB"] = { name : "Homebrew", abbreviation : "HB", group : "Testing" };
MagicItemsList["lantern of testing"] = {
  name : "Lantern of Testing",
  source : ["HB", 0],
  type : "Wondrous Item",
  rarity : "very rare",
  attunement : true,
  description : "It glows whenever a test passes.",
  descriptionFull : ["This lantern *glows* whenever a test passes.", "It goes out when one fails."]
};
MagicItemsList["tester's rod"] = {
  name : "Tester's Rod",
  source : ["HB", 0],
  type : "Rod",
  rarity : "uncommon",
  description : "It comes in two lengths.",
  choices : ["Short", "Long"],
  "short" : { rarity : "common" },
  "long" : { name : "Long Rod of Testing", rarity : "rare", descriptionFull : "It reaches every corner." }
};`;

/** Adds the script in the window that is open, and closes it. */
async function addScript(page: Page): Promise<void> {
  const window = page.getByRole('dialog', { name: 'Add-on scripts' });
  await window
    .locator('input[type=file]')
    .setInputFiles({ name: 'testing.js', mimeType: 'text/javascript', buffer: Buffer.from(SCRIPT) });
  await expect(window).toContainText("2 magic items found: Lantern of Testing, Tester's Rod", { timeout: READING });
  await window.getByRole('button', { name: 'Close' }).click();
  await expect(window).toBeHidden();
}

test("an item of the game master's script shows its rarity and text on a device without the script", async ({
  browser,
}) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  const bram = await device(browser, service, 'Bram');

  await encounterWithGoblin(mara);
  await mara.getByRole('button', { name: 'Add-on scripts' }).click();
  await addScript(mara);
  // The script stays in this browser.
  await mara.reload();
  await mara.getByRole('button', { name: '+ From the list' }).click();
  const list = mara.getByRole('dialog', { name: 'Choose a magic item' });
  await expect(list).toContainText('From your add-on scripts', { timeout: READING });
  await expect(list).toContainText('Cloak of Protection');
  await list.getByRole('button', { name: /^Lantern of Testing/ }).click();
  await expect(list).toBeHidden();
  await expect(mara.getByLabel('What')).toHaveValue('Lantern of Testing');
  await startFight(mara);

  const loot = mara.getByRole('region', { name: 'Loot pile' });
  await loot.getByRole('button', { name: 'Hand out' }).click();
  const handOut = mara.getByRole('dialog', { name: 'Loot pile Hand out Lantern of Testing' });
  await expect(handOut).toContainText('Very rare');
  await expect(handOut.getByRole('region', { name: 'What it does' })).toContainText('It goes out when one fails.');
  await handOut.getByRole('button', { name: 'Hand out', exact: true }).click();
  await expect(handOut).toBeHidden();

  const ask = bram.getByRole('dialog', { name: 'Mara hands out Lantern of Testing' });
  await expect(ask).toContainText('Very rare');
  await expect(ask.getByRole('region', { name: 'What it does' })).toHaveText(
    'Wondrous Item, very rare (requires attunement)\n\nThis lantern glows whenever a test passes.\n\n' +
      'It goes out when one fails.',
    { useInnerText: true },
  );
  await expect(ask.getByRole('button', { name: 'Want' })).toBeVisible();
});

test('an item nobody knows goes with its name; its script can be added right there, and a version picked', async ({
  browser,
}) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  // As an iPad types it.
  await fightWithLoot(mara, 'tester’s rod');
  await mara.getByRole('region', { name: 'Loot pile' }).getByRole('button', { name: 'Hand out' }).click();
  const handOut = mara.getByRole('dialog', { name: 'Loot pile Hand out tester’s rod' });
  await expect(handOut).toContainText('Only the name goes along', { timeout: READING });
  await handOut.getByRole('button', { name: 'Add-on scripts' }).click();
  await addScript(mara);
  await expect(handOut).toContainText('Uncommon');
  await handOut.getByRole('combobox', { name: 'Which version' }).selectOption('Long');
  await expect(handOut).toContainText('Rare');
  await expect(handOut.getByRole('region', { name: 'What it does' })).toContainText('It reaches every corner.');
  await handOut.getByRole('radio', { name: 'Bram' }).check();
  await handOut.getByRole('button', { name: 'Hand out', exact: true }).click();
  await expect(handOut).toBeHidden();
  expect(service.offers.offers[0]).toMatchObject({
    name: 'Long Rod of Testing',
    rarity: 'rare',
    note: 'Rod, rare\n\nIt reaches every corner.',
    to: 'Bram',
  });
});

test('a script with a mistake is named, taken out again, and hand-outs work without it', async ({ browser }) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  await encounterWithGoblin(mara);
  await mara.getByRole('button', { name: 'Add-on scripts' }).click();
  const window = mara.getByRole('dialog', { name: 'Add-on scripts' });
  await window
    .locator('input[type=file]')
    .setInputFiles({ name: 'broken.js', mimeType: 'text/javascript', buffer: Buffer.from('MagicItemsList[ = 1;') });
  await expect(window.getByRole('listitem')).toContainText('there is a mistake in the file', { timeout: READING });
  await window.getByRole('button', { name: 'Remove broken.js' }).click();
  await expect(window).toContainText('No add-on scripts yet.');
});

test('an item without a proper name in a script leaves the list and the hand-out window usable', async ({
  browser,
}) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  await encounterWithGoblin(mara);
  await mara.getByRole('button', { name: 'Add-on scripts' }).click();
  const scripts = mara.getByRole('dialog', { name: 'Add-on scripts' });
  const item = (key: string, name: string) =>
    `MagicItemsList[${JSON.stringify(key)}] = { name: ${name}, source: [["HB", 0]], type: "Wondrous Item", description: "x" };`;
  await scripts.locator('input[type=file]').setInputFiles({
    name: 'odd.js',
    mimeType: 'text/javascript',
    buffer: Buffer.from(`${item('odd one', '5')}\n${item('bell of testing', '"Bell of Testing"')}`),
  });
  await expect(scripts).toContainText('Bell of Testing', { timeout: READING });
  await scripts.getByRole('button', { name: 'Close' }).click();
  await mara.getByRole('button', { name: '+ From the list' }).click();
  const list = mara.getByRole('dialog', { name: 'Choose a magic item' });
  await expect(list).toContainText('Cloak of Protection');
  await list.getByRole('button', { name: /^Bell of Testing/ }).click();
  await startFight(mara);
  await mara.getByRole('region', { name: 'Loot pile' }).getByRole('button', { name: 'Hand out' }).click();
  await expect(mara.getByRole('dialog', { name: 'Loot pile Hand out Bell of Testing' })).toContainText('Wondrous Item');
});

test('a hand-out that still waits for a script that never ends is not sent once its window is closed', async ({
  browser,
}) => {
  const service = table();
  const mara = await device(browser, service, 'Mara');
  await fightWithLoot(mara, 'Odd Lamp');
  const loot = mara.getByRole('region', { name: 'Loot pile' });
  const handOut = mara.getByRole('dialog', { name: 'Loot pile Hand out Odd Lamp' });
  const give = handOut.getByRole('button', { name: 'Hand out', exact: true });
  await loot.getByRole('button', { name: 'Hand out' }).click();
  await expect(handOut).toContainText('Only the name goes along', { timeout: READING });
  await handOut.getByRole('button', { name: 'Add-on scripts' }).click();
  const scripts = mara.getByRole('dialog', { name: 'Add-on scripts' });
  await scripts
    .locator('input[type=file]')
    .setInputFiles({ name: 'endless.js', mimeType: 'text/javascript', buffer: Buffer.from('for (;;);') });
  await expect(scripts).toContainText('Reading the items');
  await scripts.getByRole('button', { name: 'Close' }).click();

  await give.click();
  await expect(give).toBeDisabled();
  await handOut.getByRole('button', { name: 'Close' }).click();
  await expect(handOut).toBeHidden();
  // Longer than a hand-out waits for the list (PATIENCE in src/dm/items.svelte.ts).
  await mara.waitForTimeout(6000);
  expect(service.offers.offers).toHaveLength(0);

  // Not closed, it goes after that wait, with its name alone; the fight goes on beside the script.
  await mara.getByRole('button', { name: 'Next turn' }).click();
  await loot.getByRole('button', { name: 'Hand out' }).click();
  await give.click();
  await expect(handOut).toBeHidden();
  expect(service.offers.offers).toMatchObject([{ name: 'Odd Lamp', rarity: '', note: '' }]);
});

test("a character's script on this device is taken over with one tap", async ({ page }) => {
  const day = '2026-12-16T00:00:00.000Z';
  const key = '2026/12/16 - Testing gear.js';
  const data = currentCharacter('paladin8-warlock2');
  data.fields['User_Imported_Files.Stringified'] = { value: `(${JSON.stringify({ [key]: SCRIPT })})` };
  const meta = {
    id: 'script-paladin',
    name: 'Test Script Paladin',
    classes: 'Paladin 8, Warlock 2',
    species: '',
    addOns: { files: [key], manual: false },
    created: day,
    updated: day,
  };
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [{ meta, data }],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('link', { name: 'Test Script Paladin' }).first()).toBeVisible();

  await encounterWithGoblin(page);
  await page.getByRole('button', { name: 'Add-on scripts' }).click();
  const window = page.getByRole('dialog', { name: 'Add-on scripts' });
  await expect(window).toContainText('in “Test Script Paladin”');
  await window.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(window).toContainText('2 magic items found', { timeout: READING });
  // It stands in the list above now, and is offered no more.
  await expect(window.getByRole('listitem')).toHaveText(/^Testing gear\.js/);
});
