// Notes pages in a real browser: an empty line the player leaves between two blocks shows as a gap when the
// page is read (Remph's pick "in notes only", 2026-11-07), and it stays in the sheet's field.
import { expect, test } from '@playwright/test';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** About half a line of 15 px text: how much more space a gap must add than the usual line spacing. */
const MIN_GAP_PX = 8;

test('an empty line on a notes page shows as a gap', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });

  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('button', { name: '+ Add page' }).click();
  const left = page.getByLabel('Left column');
  await left.fill('Camp\nWatch order\n\n\nNext session');
  await left.blur();
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  const lines = page.getByRole('tabpanel').locator('.col p');
  await expect(lines).toHaveText(['Camp', 'Watch order', 'Next session']);
  // Three empty lines make one gap, above the line after them only.
  const gaps = await lines.evaluateAll((all) => all.map((line) => line.classList.contains('gap')));
  expect(gaps).toEqual([false, false, true]);
  const [camp, watch, next] = await Promise.all([0, 1, 2].map((i) => lines.nth(i).boundingBox()));
  if (!camp || !watch || !next) throw new Error('the lines have no size');
  // The gap is clearly wider than the space between two lines that follow each other.
  const usual = watch.y - (camp.y + camp.height);
  expect(next.y - (watch.y + watch.height)).toBeGreaterThan(usual + MIN_GAP_PX);

  // The empty lines stay in the page's field, for the PDF export.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Left column')).toHaveValue('Camp\nWatch order\n\n\nNext session');

  // The printed notes page keeps the gap too: the print sheet's own margins must not swallow it (review of #69).
  // A string, not a function: this file is type-checked with Node's types, which have no `window`.
  await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
  const printed = page.locator('.print-sheet .flow p');
  await expect(printed).toHaveText(['Camp', 'Watch order', 'Next session']);
  // Its two columns may balance the lines apart, so the test reads the margin instead of the positions.
  await expect(printed.nth(1)).toHaveCSS('margin-top', '0px');
  await expect(printed.nth(2)).not.toHaveCSS('margin-top', '0px');
  await page.evaluate("window.dispatchEvent(new Event('afterprint'))");
  expect(errors).toEqual([]);
});

test('the notes field shows the marks MPMB writes there as the sheet does', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const changesAlert = page.getByRole('dialog', { name: 'Changes alert' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Close', exact: true }).last().click();
  });

  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  // An empty field is a text box at once. The line has MPMB's weapon-mastery shape (UI review 5, 05).
  await page.getByRole('tab', { name: 'Notes' }).click();
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.fill(
    "#◆ Dagger: Nick# (Weapon Mastery, SRD'24 90)\nI can make the extra attack as part of the Attack action.",
  );
  await notes.blur();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  // Typing keeps the box open; Done shows the text as the sheet does: the name bold, no # marks.
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const panel = page.getByRole('tabpanel');
  await expect(panel.locator('b.name')).toHaveText('◆ Dagger: Nick');
  await expect(panel).not.toContainText('#');
  await expect(notes).toBeHidden();

  // Edit gives the marks back, as they stay in the sheet's field.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(notes).toHaveValue(/^#◆ Dagger: Nick# /);
  expect(errors).toEqual([]);
});
