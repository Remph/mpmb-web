// MPMB's other sheet types (src/engine/sheet-types.ts) in the browser: Fill MPMB PDF on a blank Colorful
// Letter or Printer Friendly sheet goes through MPMB's import in other workers, and the filled PDF imports
// again onto Colorful A4. Needs MPMB's blank PDFs, which the repo doesn't hold: MPMB_LETTER_BLANK_PDF,
// MPMB_PF_BLANK_PDF and MPMB_PFR_BLANK_PDF name a blank v24.2.1 "Colorful - Letter", "Printer Friendly" and
// "Printer Friendly - Redesign" sheet; a run without them skips these tests.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

/** The engine starts, then three more workers open a sheet each. */
const SLOW = 120_000;

const BLANKS = [
  { type: 'Colorful - Letter', env: 'MPMB_LETTER_BLANK_PDF' },
  { type: 'Printer Friendly', env: 'MPMB_PF_BLANK_PDF' },
  { type: 'Printer Friendly - Redesign', env: 'MPMB_PFR_BLANK_PDF' },
] as const;

for (const { type, env } of BLANKS) {
  const blank = process.env[env];
  test(`the wizard goes into a blank ${type} PDF and comes back from it`, async ({ page }, info) => {
    test.skip(!blank, `${env} names no blank ${type} sheet`);
    test.setTimeout(SLOW * 4);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const day = '2026-12-14T00:00:00.000Z';
    const backup = {
      format: 'mpmb-web-backup',
      version: 1,
      created: day,
      sheet: CURRENT_SHEET,
      characters: [
        {
          meta: {
            id: 'wizard',
            name: 'Test Wizard',
            classes: 'Wizard 10',
            species: '',
            addOns: { files: [], manual: false },
            created: day,
            updated: day,
          },
          data: currentCharacter('wizard10-evoker'),
        },
      ],
    };
    await page.goto('./');
    await page.locator('input[accept=".json,application/json"]').setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
    await page.getByRole('link', { name: /Test Wizard/ }).click();

    // Fill MPMB PDF: the window names the sheets, and a blank of another type says how it was filled.
    await page.getByRole('button', { name: /Sheet menu/ }).click({ timeout: SLOW });
    await page.getByRole('button', { name: /^Fill MPMB PDF/ }).click();
    const fillWindow = page.getByRole('dialog', { name: 'Fill MPMB PDF' });
    await expect(fillWindow).toContainText('“Printer Friendly - Redesign”');
    const download = page.waitForEvent('download', { timeout: SLOW * 2 });
    await fillWindow.locator('input[type="file"]').setInputFiles(blank ?? '');
    const filled = info.outputPath('filled.pdf');
    await (await download).saveAs(filled);
    await expect(fillWindow).toContainText('is in your downloads');
    await expect(fillWindow).toContainText("This isn't a Colorful A4 sheet");
    await fillWindow.getByRole('button', { name: 'Close' }).last().click();

    // The filled PDF imports onto Colorful A4, as a second wizard.
    await page.goto('./');
    await page
      .locator('input[accept=".pdf,application/pdf"]')
      .first()
      .setInputFiles({ name: 'filled.pdf', mimeType: 'application/pdf', buffer: fs.readFileSync(filled) });
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Keep both' })
      .click({ timeout: SLOW * 2 });
    await expect(page.getByText(`The sheet was “${type}”`)).toBeVisible({ timeout: SLOW });
    await expect(page.getByRole('link', { name: /Test Wizard/ })).toHaveCount(2);

    // Its spells came along: MPMB's import left the two-page spell sheet out, the app made it again.
    await page
      .getByRole('link', { name: /Test Wizard/ })
      .first()
      .click();
    await page.getByRole('tab', { name: 'Spells' }).click({ timeout: SLOW });
    await expect(page.getByText('Fireball').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('a character kept on an older sheet fills a blank Printer Friendly PDF from that sheet', async ({
  page,
}, info) => {
  const blank = process.env.MPMB_PF_BLANK_PDF;
  test.skip(!blank, 'MPMB_PF_BLANK_PDF names no blank Printer Friendly sheet');
  test.setTimeout(SLOW * 4);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // The SRD paladin on the kept v24.2.0, its update undone: saved as changes to v24.2.0's blank, so the worker
  // that hands it to MPMB's import opens it on v24.2.0 too (review of #139).
  const paladin = JSON.parse(fs.readFileSync('test/characters/paladin8-warlock2.json', 'utf8')) as {
    info: Record<string, string>;
  };
  const OLD = paladin.info.SheetVersion ?? '';
  expect(OLD).not.toBe(CURRENT_SHEET.version);
  const day = '2026-11-01T00:00:00.000Z';
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: { type: CURRENT_SHEET.type, version: OLD },
    characters: [
      {
        meta: {
          id: 'older-paladin',
          name: 'Test Paladin / Warlock',
          classes: 'Paladin 8, Warlock 2',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
          sheetUpdate: { from: OLD, to: CURRENT_SHEET.version, date: day, seen: true, changes: 0, undone: true },
        },
        data: paladin,
      },
    ],
  };
  await page.goto('./');
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: /Test Paladin/ }).click();
  await expect(page.getByRole('status').filter({ hasText: `stays on MPMB's sheet v${OLD}` })).toBeVisible({
    timeout: SLOW,
  });

  await page
    .getByRole('button', { name: /Sheet menu/ })
    .filter({ hasText: 'Sheet menu' })
    .click();
  await page.getByRole('button', { name: /^Fill MPMB PDF/ }).click();
  const fillWindow = page.getByRole('dialog', { name: 'Fill MPMB PDF' });
  const download = page.waitForEvent('download', { timeout: SLOW * 2 });
  await fillWindow.locator('input[type="file"]').setInputFiles(blank ?? '');
  await (await download).saveAs(info.outputPath('filled.pdf'));
  await expect(fillWindow).toContainText("This isn't a Colorful A4 sheet");
  expect(errors).toEqual([]);
});
