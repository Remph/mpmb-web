// The house rule "double advantage and disadvantage" in a real browser: with
// its homebrew switch on, the advantage window offers three d20 too, the roll shows two arrows, and the mark
// stays after a reload. The PDF's own boxes show plain advantage.
import { expect, test } from '@playwright/test';
import { kept } from './kept.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;

test('a skill marked with double advantage shows two arrows, also after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  await page.addLocatorHandler(changesAlert, async () => {
    await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
  });

  await page.goto('./');
  await page.getByRole('button', { name: 'Homebrew rules' }).click();
  await page.getByRole('switch', { name: 'Double advantage and disadvantage' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

  const stealth = page.locator('button.skill', { hasText: 'Stealth' });
  // A skill with a number rolls (e2e/dice.spec.ts); this character has no class yet, so its skills show no
  // number and a tap opens the advantage window at once, as before.
  await stealth.click();
  const window = page.getByRole('dialog', { name: 'Stealth' });
  await expect(window.getByRole('button')).toHaveText([
    'Normal',
    '▲ Advantage',
    '▲▲ Double Advantagethree d20, keep the highest',
    '▼ Disadvantage',
    '▼▼ Double Disadvantagethree d20, keep the lowest',
    '',
  ]);
  await window.getByRole('button', { name: /Double Advantage/ }).click();
  // The arrows and the short word on screen; screen readers hear the full word in the row's name instead.
  await expect(stealth.locator('.edge > [aria-hidden="true"]')).toHaveText('▲▲Adv');
  await expect(stealth).toHaveAccessibleName(/double advantage/);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await kept(page, '"doubleEdges"');

  await page.reload();
  await expect(page.locator('button.skill', { hasText: 'Stealth' }).locator('.edge > [aria-hidden="true"]')).toHaveText(
    '▲▲Adv',
    {
      timeout: STARTUP,
    },
  );
  // Plain advantage takes the double away; the window shows it as the one picked.
  await page.locator('button.skill', { hasText: 'Stealth' }).click();
  await expect(window.getByRole('button', { name: /Double Advantage/ })).toHaveAttribute('aria-pressed', 'true');
  // The picked row keeps its green under the pointer, too.
  const picked = window.getByRole('button', { name: /Double Advantage/ });
  await page.mouse.move(0, 0);
  const green = await page.evaluate(
    "getComputedStyle(document.querySelector('.choice.adv[aria-pressed=false]')).color",
  );
  await expect(picked).toHaveCSS('color', String(green));
  await picked.hover();
  await expect(picked).toHaveCSS('color', String(green));
  await window.getByRole('button', { name: 'Advantage', exact: true }).click();
  await expect(page.locator('button.skill', { hasText: 'Stealth' }).locator('.edge > [aria-hidden="true"]')).toHaveText(
    '▲Adv',
  );
  expect(errors).toEqual([]);
});
