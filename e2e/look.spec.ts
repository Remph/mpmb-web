// The Look window in a real browser: a theme picked there shows at once, survives a reload without a
// flash of the old one (public/look.js runs before the first paint), and "Like the device" follows the device.
import { expect, test } from '@playwright/test';

test('a theme picked in the Look window shows at once and after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'purple');
  await expect(html).toHaveAttribute('data-mode', 'light');
  // The browser's own bar goes with the theme.
  const browserBar = page.locator('meta[name="theme-color"]');
  await expect(browserBar).toHaveAttribute('content', '#4b3fa0');

  await page.getByRole('button', { name: 'Look' }).click();
  const look = page.getByRole('dialog', { name: 'Look' });
  await look.getByRole('button', { name: 'OLED black' }).click();
  await expect(html).toHaveAttribute('data-theme', 'oled');
  // OLED is dark whatever the device says; its light and dark buttons are off.
  await expect(html).toHaveAttribute('data-mode', 'dark');
  await expect(look.getByRole('button', { name: 'Light', exact: true })).toBeDisabled();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(browserBar).toHaveAttribute('content', '#000'); // As the build shortens it.
  // The maker's logo at the page's end has a file for light grounds and one for dark ones.
  await expect(page.locator('main img[src*="logo-for-dark"]')).toBeVisible();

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
  await expect(browserBar).toHaveAttribute('content', '#48309a');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-mode', 'dark');
  await expect(browserBar).toHaveAttribute('content', '#0b0720');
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
  await menu.getByRole('button', { name: /^Sheet colour/ }).click();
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

test('the Sheet menu says on one page what everything does or is set to', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 700 });
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: 120_000 });
  await expect(page.getByText('Saved')).toBeVisible();

  // The Build screen's menu has nothing to print from.
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  const menu = page.getByRole('dialog', { name: 'Sheet menu' });
  await expect(menu.getByRole('button', { name: /^Level up Choose a class first/ })).toBeDisabled();
  await expect(menu.getByRole('button', { name: /^Print/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Done: to the play view' }).click();
  await page.getByRole('button', { name: /Sheet menu/ }).click();
  await expect(menu.getByRole('button', { name: /^Print A4 pages/ })).toBeVisible();
  await expect(menu.getByRole('button', { name: /^Sheet colour Purple \(default\)/ })).toBeVisible();
  await expect(menu.getByRole('button', { name: /^Start over clears the character/ })).toBeVisible();
  // On a laptop the whole menu fits, the folded full menu included.
  await expect(menu.getByText('MPMB’s full menu')).toBeInViewport({ ratio: 1 });

  // A value changes where it stands: the language at once, the menu stays open.
  await menu.getByRole('button', { name: /^Language English/ }).click();
  const language = page.getByRole('dialog', { name: 'Bogenmenü' }).getByRole('button', { name: /^Sprache Deutsch/ });
  await expect(language).toBeVisible();
  // The same button in the other language: someone on the keyboard stays where they are.
  await expect(language).toBeFocused();
});
