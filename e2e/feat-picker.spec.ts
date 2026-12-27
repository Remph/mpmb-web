// The feats step's "Add a feat" window: a tap shows what a feat does and adds nothing; "Take …"
// adds it. On a phone the text takes the list's place and "All feats" leads back to the same row.
import { expect, test, type Page } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
/** The phone the group's layouts are checked on (kit size phone-390). */
const PHONE = { width: 390, height: 844 };

/** A new character on the feats step: the step's card, its "Add a feat" window and the feats listed in it. */
async function openFeats(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const rail = page.getByRole('navigation', { name: 'Steps' });
  await expect(rail).toBeVisible({ timeout: STARTUP });
  await rail.getByRole('button', { name: 'Feats', exact: false }).click();
  const picker = page.getByRole('dialog', { name: 'Add a feat' });
  return {
    card: page.locator('section.step-card').filter({ has: page.getByRole('heading', { name: 'Feats', exact: true }) }),
    picker,
    /** A feat's row in the list (its name, type line and source make the button's name). */
    row: (feat: string) => picker.locator('li button', { hasText: feat }),
  };
}

test('a feat is read before it is taken, beside the list and on a phone', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const { card, picker, row } = await openFeats(page);
  await card.getByRole('button', { name: '+ Add a feat' }).click();
  await expect(picker.getByText('Tap a feat to read what it does.')).toBeVisible();

  // A tap shows the rule text (MPMB's full text, with its bold names) and leaves the sheet alone.
  await row('Grappler').click();
  await expect(picker.getByRole('heading', { name: 'Grappler' })).toBeVisible();
  await expect(picker.locator('.rule b', { hasText: 'Punch and Grab' })).toBeVisible();
  await expect(row('Grappler')).toHaveAttribute('aria-pressed', 'true');
  await row('Alert').click();
  await expect(picker.getByRole('heading', { name: 'Alert' })).toBeVisible();
  await expect(card.getByText('No feats yet', { exact: false })).toBeVisible();

  // The one main action adds it.
  await picker.getByRole('button', { name: 'Take Alert' }).click();
  await expect(picker).toBeHidden();
  await expect(card.locator('.feat b', { hasText: 'Alert' })).toBeVisible();

  // On a phone the text replaces the list, and "All feats" goes back to the row it came from.
  await page.setViewportSize(PHONE);
  await card.getByRole('button', { name: '+ Add a feat' }).click();
  await row('Skilled').click();
  await expect(picker.getByRole('heading', { name: 'Skilled' })).toBeFocused();
  await expect(row('Savage Attacker')).toBeHidden();
  await picker.getByRole('button', { name: 'All feats' }).click();
  await expect(row('Skilled')).toBeFocused();
  await expect(picker.getByRole('heading', { name: 'Skilled' })).toBeHidden();

  expect(errors).toEqual([]);
});

test('a feat just taken is known and off the list before MPMB answers, so the list stays still under a tap', async ({
  page,
}) => {
  const answers = await holdableAnswers(page);
  const { card, picker, row } = await openFeats(page);
  await card.getByRole('button', { name: '+ Add a feat' }).click();
  await row('Alert').click();
  await answers.hold();
  await picker.getByRole('button', { name: 'Take Alert' }).click();
  await expect(card.locator('.feat small')).toHaveText(/^Origin feat/);

  await card.getByRole('button', { name: '+ Add a feat' }).click();
  await expect(row('Skilled')).toBeVisible();
  await expect(row('Alert')).toHaveCount(0);
  await expect(card.locator('.feat p')).toHaveCount(0);
  // MPMB's answer comes between the press and the lift.
  await row('Skilled').hover();
  await page.mouse.down();
  await answers.letThrough();
  // What the feat does is written by MPMB: its answer is in.
  await expect(card.locator('.feat p')).toBeAttached();
  await page.mouse.up();
  await expect(picker.getByRole('heading', { name: 'Skilled' })).toBeVisible();
  await expect(row('Alert')).toHaveCount(0);
});
