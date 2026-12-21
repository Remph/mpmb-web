// Closing windows on a touch screen. A window the browser closes on its own, without a cancel event first (a second
// Escape, and what Safari on an iPad seemed to do on a tap), closes for good, as its X would, instead of coming
// straight back. And the X closes when the finger lifts, even if the click after it never comes: on an iPad a tap on
// the X only made the window jump, and it took several taps to close.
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

  // The same on a tap: the browser closes the window as the finger lifts, before the tap's click, which then lands on
  // what lay under the window (here the button that opens it). It goes nowhere.
  await opener.click();
  await expect(window).toBeVisible();
  await page.evaluate(`(() => {
    const dialog = document.querySelector('dialog[open]');
    dialog.querySelector('button.close').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
    dialog.close();
  })()`);
  await expect(page.locator('dialog')).toHaveCount(0);
  await opener.dispatchEvent('click', { detail: 1 });
  await page.waitForTimeout(100);
  await expect(page.locator('dialog')).toHaveCount(0);

  // The window still opens and closes as before.
  await opener.click();
  await expect(window).toBeVisible();
  await window.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

/**
 * A finger on the X, as a touch screen sends it: pointerdown and pointerup only (the click after them is what iOS
 * lost). `offX` lifts the finger 40 px left of the X. Page code as a string: the e2e types have no DOM.
 */
const touchX = (offX: boolean): string => `(() => {
  const x = document.querySelector('dialog[open] button.close');
  const rect = x.getBoundingClientRect();
  const y = rect.top + rect.height / 2;
  const middle = rect.left + rect.width / 2;
  const touch = { pointerId: ${offX ? 7 : 8}, pointerType: 'touch', bubbles: true, clientY: y };
  x.dispatchEvent(new PointerEvent('pointerdown', { ...touch, clientX: middle }));
  x.dispatchEvent(new PointerEvent('pointerup', { ...touch, clientX: ${offX ? 'rect.left - 40' : 'middle'} }));
})()`;

test('a touch on the X closes the window as the finger lifts, and its late click goes nowhere', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  const opener = page.getByRole('button', { name: 'Homebrew rules' });
  await opener.click();
  const window = page.getByRole('dialog', { name: 'Homebrew rules' });
  await expect(window).toBeVisible();

  // A finger that slid off the X before lifting cancels, as a click would.
  await page.evaluate(touchX(true));
  await expect(window).toBeVisible();

  // Closed on the lift, without a click.
  await page.evaluate(touchX(false));
  await expect(page.locator('dialog')).toHaveCount(0);
  // The tap's click comes late and lands on what was under the window (here the button that opens it): dropped.
  await opener.dispatchEvent('click', { detail: 1 });
  await page.waitForTimeout(100);
  await expect(page.locator('dialog')).toHaveCount(0);
  // A tap after that works as usual.
  await opener.click();
  await expect(window).toBeVisible();
  expect(errors).toEqual([]);
});

test('a window holding the focus itself shows no ring around the whole window', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Homebrew rules' }).click();
  const window = page.getByRole('dialog', { name: 'Homebrew rules' });
  await expect(window).toBeVisible();
  // After a key, a focus moved by script counts as visible: the case in which the browser would ring the window.
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(`(() => {
    const dialog = document.querySelector('dialog[open]');
    dialog.focus();
    return document.activeElement === dialog && dialog.matches(':focus-visible') ? getComputedStyle(dialog).outlineStyle : 'not focused';
  })()`);
  expect(outline).toBe('none');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });

  test('the page behind an open window does not scroll', async ({ page }) => {
    await page.goto('./');
    const html = page.locator('html');
    await expect(html).not.toHaveCSS('overflow', 'hidden');
    await page.getByRole('button', { name: 'Homebrew rules' }).click();
    await expect(page.getByRole('dialog', { name: 'Homebrew rules' })).toBeVisible();
    await expect(html).toHaveCSS('overflow', 'hidden');
    // The lock is for the screen; a print taken with the window open keeps the page's own overflow.
    await page.emulateMedia({ media: 'print' });
    await expect(html).not.toHaveCSS('overflow', 'hidden');
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(html).not.toHaveCSS('overflow', 'hidden');
  });
});

test('a laptop page keeps its scroll bar behind a window', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Homebrew rules' }).click();
  await expect(page.getByRole('dialog', { name: 'Homebrew rules' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
});
