// The Build screen's steps say what they hold only once the engine has answered ("Choices · None" becomes "3 still
// open"). A tap on a step that this answer falls into must still open it.
import { expect, test } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const DAY = '2026-12-23T00:00:00.000Z';

test('a step opens although what it holds changes between the press and the lift', async ({ page }) => {
  const answers = await holdableAnswers(page);
  const meta = {
    id: 'steps-paladin',
    name: 'Test Steps Paladin',
    classes: 'Paladin 8, Warlock 2',
    species: '',
    addOns: { files: [], manual: false },
    created: DAY,
    updated: DAY,
  };
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: DAY,
    sheet: CURRENT_SHEET,
    characters: [{ meta, data: currentCharacter('paladin8-warlock2') }],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: meta.name }).first().click();
  await expect(page.locator('.status')).toHaveText(/Saved/, { timeout: STARTUP });

  await answers.hold();
  await page.goto(`./#/character/${meta.id}/build`);
  const choices = page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: /^Choices/ });
  await expect(choices).toHaveText(/None/);
  // On the word itself, not beside it: the answer puts another element in its place.
  const word = await choices.getByText('Choices').boundingBox();
  if (!word) throw new Error('the step shows no name');
  await page.mouse.move(word.x + word.width / 2, word.y + word.height / 2);
  await page.mouse.down();
  await answers.letThrough();
  await expect(choices).toHaveText(/still open/);
  await page.mouse.up();
  await expect(choices).toHaveAttribute('aria-current', 'step');
});
