// The line that says when a campaign was last saved as a file, and the reminder in the Session place: only once
// something changed and the last file is some days old. Made-up names only.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { go } from './dm-prepare.ts';

const saveButton = (page: Page) => page.getByRole('button', { name: 'Save the campaign' });
const line = (page: Page) => page.locator('.last');

/** On this day, for someone who ran a game before: the first evening's steps would have the filled button. */
async function visit(page: Page, day: string): Promise<void> {
  await page.clock.setFixedTime(new Date(`${day}T20:00:00`));
  await page.goto('./');
  await page.evaluate(`localStorage.setItem('mpmb-web.dm', JSON.stringify({
    ...JSON.parse(localStorage.getItem('mpmb-web.dm') ?? '{}'), firstEvening: 'done' }))`);
  await page.goto('./#/dm/session');
  await page.reload();
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
}

async function rename(page: Page, name: string): Promise<void> {
  const box = page.getByLabel('Name', { exact: true });
  await box.fill(name);
  await box.blur();
  await expect(page.getByLabel('Campaign', { exact: true }).locator('option:checked')).toHaveText(name);
}

async function saveFile(page: Page): Promise<string> {
  const [file] = await Promise.all([page.waitForEvent('download'), saveButton(page).click()]);
  return readFile(await file.path(), 'utf8');
}

test('the campaign’s page says when it was last saved, and reminds after some days with changes', async ({ page }) => {
  await visit(page, '2026-12-01');
  // Nothing in it: nothing to save, nothing to say.
  await expect(saveButton(page)).toBeDisabled();
  await expect(line(page)).toHaveCount(0);
  await rename(page, 'The Drowned Bell');
  await expect(line(page)).toHaveText('No saved file on record yet.');
  await expect(saveButton(page)).not.toHaveClass(/primary/);

  await visit(page, '2026-12-06');
  await expect(line(page)).toHaveText(/^No saved file on record yet\. The campaign lives only in this browser/);
  await expect(saveButton(page)).toHaveClass(/primary/);
  await saveFile(page);
  await expect(line(page)).toHaveText('Last saved as a file today.');
  await expect(saveButton(page)).not.toHaveClass(/primary/);

  // Nothing changed since: the file is as good as new.
  await visit(page, '2026-12-18');
  await expect(line(page)).toHaveText('Last saved as a file 12 days ago.');
  await rename(page, 'The Drowned Bell, again');
  await expect(line(page)).toHaveText(/^Last saved as a file 12 days ago\. Changed since\./);
  await expect(saveButton(page)).toHaveClass(/primary/);

  // The other places say it too, without the reminder.
  await go(page, 'Monsters');
  await expect(page.getByRole('button', { name: 'From Foundry' })).toBeVisible();
  await expect(line(page)).toHaveText('Last saved as a file 12 days ago.');
  await expect(saveButton(page)).not.toHaveClass(/primary/);
});

test('a campaign loaded on another device goes by the date of its file', async ({ page, browser }) => {
  await visit(page, '2026-12-01');
  await rename(page, 'The Drowned Bell');
  const file = await saveFile(page);

  const other = await browser.newContext({ locale: 'en-US' });
  const tablet = await other.newPage();
  await visit(tablet, '2026-12-11');
  await tablet
    .locator('input[type=file][accept*=json]')
    .setInputFiles({ name: 'bell.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect(tablet.getByText('Loaded: the campaign "The Drowned Bell"')).toBeVisible();
  await expect(line(tablet)).toHaveText('Last saved as a file 10 days ago.');
  await expect(saveButton(tablet)).not.toHaveClass(/primary/);
  await rename(tablet, 'The Bell');
  await expect(saveButton(tablet)).toHaveClass(/primary/);
  await other.close();
});

test('a file saved in one tab counts in the other, also when that one showed no line meanwhile', async ({
  context,
}) => {
  const notes = await context.newPage();
  await visit(notes, '2026-12-01');
  await rename(notes, 'The Drowned Bell');
  const fight = await context.newPage();
  await visit(fight, '2026-12-06');
  await expect(saveButton(fight)).toHaveClass(/primary/);
  await go(fight, 'Fight');
  await expect(line(fight)).toHaveCount(0);

  await notes.bringToFront();
  await visit(notes, '2026-12-06');
  await saveFile(notes);
  await fight.bringToFront();
  await go(fight, 'Session');
  await expect(line(fight)).toHaveText('Last saved as a file today.');
  await expect(saveButton(fight)).not.toHaveClass(/primary/);
});
