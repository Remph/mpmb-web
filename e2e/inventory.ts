import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Opens the Inventory tab and returns the Lager's line at its end, once the tab has filled in.
 *
 * Right after "Done: to the play view" on a new character the engine is still sending the sheet: a moment after the
 * tab shows, the gear card grows and "Other holdings" appears, which moves the Lager's line down by about 260 px. A
 * click whose press landed on "Open the Lager" before that move and whose release landed after it ends on the coins
 * card and opens nothing. "Other holdings" comes with that last part of the sheet, so the line no longer moves once it
 * shows.
 */
export async function openInventory(page: Page, timeout?: number): Promise<Locator> {
  await page.getByRole('tab', { name: 'Inventory' }).click({ timeout });
  await expect(page.getByRole('textbox', { name: 'Other holdings' })).toBeVisible({ timeout });
  return page.getByRole('region', { name: 'Lager' });
}
