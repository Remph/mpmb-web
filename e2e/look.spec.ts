// The Look window in a real browser: a theme picked there shows at once, survives a reload without a
// flash of the old one (public/look.js runs before the first paint), and "Like the device" follows the device.
import { expect, test } from '@playwright/test';

test('a theme picked in the Look window shows at once and after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'purple');
  await expect(html).toHaveAttribute('data-mode', 'light');

  await page.getByRole('button', { name: 'Look' }).click();
  const look = page.getByRole('dialog', { name: 'Look' });
  await look.getByRole('button', { name: 'OLED black' }).click();
  await expect(html).toHaveAttribute('data-theme', 'oled');
  // OLED is dark whatever the device says; its light and dark buttons are off.
  await expect(html).toHaveAttribute('data-mode', 'dark');
  await expect(look.getByRole('button', { name: 'Light', exact: true })).toBeDisabled();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');

  await look.getByRole('button', { name: 'Campfire' }).click();
  await look.getByRole('button', { name: 'Dark', exact: true }).click();
  await look.getByRole('button', { name: 'Done' }).click();

  // The look.js script sets the attributes before the app's own code: check them before the app has run.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'campfire');
  await expect(html).toHaveAttribute('data-mode', 'dark');
  await page.unroute('**/assets/*.js');

  // Back to "Like the device": the page follows the device's switch while it is open.
  await page.reload();
  await page.getByRole('button', { name: 'Look' }).click();
  await page.getByRole('dialog', { name: 'Look' }).getByRole('button', { name: 'Like the device' }).click();
  await expect(html).toHaveAttribute('data-mode', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-mode', 'dark');
});

// A character on MPMB's default purple sheet: the Look window names its colour with a small dot (the dot's
// fallback class once shared a name with the theme cards and grew to a 72 px block).
test("the Look window shows an open character's sheet colour as a small dot", async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: 120_000 });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: 120_000 });

  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page.getByRole('button', { name: /^Look/ }).click();
  const look = page.getByRole('dialog', { name: 'Look' });
  const line = look.getByText('This character: Purple (default)');
  await expect(line).toBeVisible();
  const dot = await line.locator('.dot').boundingBox();
  expect(dot?.width).toBeLessThanOrEqual(16);
  expect(dot?.height).toBeLessThanOrEqual(16);
});

// The sheet colour picked in the app: through MPMB's own Set Color Theme, so it is the character's (saved with
// it, also after a reload) and the accent follows. The Sheet colours switch in Look still turns the accent off.
test("a character's sheet colour picked in the Sheet menu colours the app and stays", async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: 120_000 });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: 120_000 });
  const app = page.locator('#app');
  await expect(app).not.toHaveAttribute('data-sheet');

  await page.getByRole('button', { name: /Sheet menu/ }).click();
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  await expect(menu.getByText('Purple (default)')).toBeVisible();
  // Its own row under the character's settings; Weight and Spells have a Change button too.
  await menu.locator('.setting', { hasText: 'Sheet colour' }).getByRole('button', { name: 'Change' }).click();
  const colours = page.getByRole('dialog', { name: 'Sheet colour' });
  await colours.getByRole('button', { name: 'Teal' }).click();
  await expect(colours.getByRole('button', { name: 'Teal' })).toHaveAttribute('aria-pressed', 'true');
  await expect(app).toHaveAttribute('data-sheet', 'teal');
  await colours.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.reload();
  await expect(app).toHaveAttribute('data-sheet', 'teal', { timeout: 120_000 });

  // Off in Look: the app keeps the theme's colour, the window says why, the character keeps its colour.
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await page.getByRole('button', { name: /^Look/ }).click();
  const look = page.getByRole('dialog', { name: 'Look' });
  await expect(look.getByText('This character: Teal')).toBeVisible();
  await look.getByRole('switch', { name: /Sheet colours/ }).click();
  await expect(app).not.toHaveAttribute('data-sheet');
  await look.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(colours.getByText(/Sheet colours are off in Look/)).toBeVisible();
  await expect(colours.getByRole('button', { name: 'Teal' })).toHaveAttribute('aria-pressed', 'true');
});
