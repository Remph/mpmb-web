// Puts characters into a fresh browser the way a player does, with a backup file on the start page, and opens one.
// How to wait for a sheet that is ready stands here once, for every test.
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CURRENT_SHEET } from './reference.ts';

/** Loading MPMB's scripts on a sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** When the backup was made and its characters last changed, for a test that doesn't say. */
const DAY = '2026-11-14T00:00:00.000Z';

/** A character in the backup: its name and sheet, and what else the test needs the start page to know of it. */
export interface InBackup {
  name: string;
  data: unknown;
  /** The rest of what the app keeps beside a sheet (CharacterMeta in src/store/characters.ts). */
  [more: string]: unknown;
}

/** Restores a backup with these characters, on the start page. Without an id, a character's name is its id. */
export async function restore(
  page: Page,
  characters: InBackup[],
  sheet: { type: string; version: string } = CURRENT_SHEET,
): Promise<void> {
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: DAY,
    sheet,
    characters: characters.map(({ data, ...meta }) => ({
      meta: {
        id: meta.name,
        classes: '',
        species: '',
        addOns: { files: [], manual: false },
        created: DAY,
        updated: DAY,
        ...meta,
      },
      data,
    })),
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  // In German too, for the tests that run in it.
  const window = page.getByRole('dialog', { name: /^(Restore backup|Sicherung einspielen)\?$/ });
  await window.getByRole('button', { name: /^(Restore|Einspielen)$/ }).click();
  await expect(page.getByRole('link', { name: characters[0]?.name }).first()).toBeVisible();
}

/**
 * Restores one character on the current sheet, opens it and waits until its sheet is ready. The top bar tells: it says
 * "Saved" only once the engine has answered. The hit points or a tab's words are no sign, they can stand there before.
 */
export async function openRestored(page: Page, character: InBackup): Promise<void> {
  await restore(page, [character]);
  await page.getByRole('link', { name: character.name }).first().click();
  await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: STARTUP });
}
