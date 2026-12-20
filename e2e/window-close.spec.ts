// A window the browser closes on its own, without a cancel event first (a second Escape, and what Safari on an iPad
// seemed to do on a tap): it closes for good, as its X would, instead of coming straight back. Before, it opened
// again at once, so on the iPad a tap on the X only made it jump and it took several taps to close.
import { expect, test } from '@playwright/test';

test('a window closed by the browser stays closed and gives the focus back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  const opener = page.getByRole('button', { name: 'Homebrew rules' });
  await opener.click();
  const window = page.getByRole('dialog', { name: 'Homebrew rules' });
  await expect(window).toBeVisible();

  // What the browser does: close() fires only the close event, no cancel.
  await window.evaluate((dialog) => (dialog as unknown as { close: () => void }).close());
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();

  // The window still opens and closes as before.
  await opener.click();
  await expect(window).toBeVisible();
  await window.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});
