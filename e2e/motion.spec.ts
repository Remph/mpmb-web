// Motion (Nick picked all eight mock-ups, 2026-11-29). The other specs run with reduced motion (playwright.config.ts);
// these switch it back on and check that each movement ends where the app without motion would be, and that a device
// set to reduce motion gets none of it. The SRD reference paladin, 92 hit points, +2 Halberd +8 / 1d10+4.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const FULL_HP = 92;
const DAMAGE = 24;
const HALBERD_BONUS = 8;
/** Long enough for any of the app's movements (the longest, the rest's dots, is about 0.7 s). */
const SETTLED = 1_200;
/** A press near a button's edge, held until the press's shrink (90 ms) is done. */
const EDGE_PX = 1.5;
const PRESS_MS = 150;
const HALF = 0.5;

/** The paladin as a backup file, restored on the start page. */
async function openPaladin(page: Page): Promise<void> {
  const paladin: unknown = JSON.parse(fs.readFileSync('test/characters/paladin8-warlock2.json', 'utf8'));
  const day = '2026-11-29T00:00:00.000Z';
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: { type: 'Colorful - A4', version: '24.2.0' },
    characters: [
      {
        meta: {
          id: 'motion-paladin',
          name: 'Test Motion Paladin',
          classes: 'Paladin 8, Warlock 2',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
        },
        data: paladin,
      },
    ],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: 'Test Motion Paladin' }).first().click();
  await expect(page.locator('button.badge').first()).toBeVisible({ timeout: STARTUP });
}

/** Every number the hit points card shows from now on, collected in the page. */
const WATCH_HP = `(() => {
  const now = document.querySelector('section.hp .now');
  window.hpSeen = [];
  new MutationObserver(() => window.hpSeen.push(Number(now.textContent))).observe(now, {
    subtree: true, childList: true, characterData: true,
  });
})()`;

async function takeDamage(page: Page, amount: number): Promise<void> {
  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  const pad = page.getByRole('dialog', { name: 'Take damage' });
  for (const digit of String(amount)) await pad.getByRole('button', { name: digit, exact: true }).click();
  await pad.getByRole('button', { name: 'Take damage', exact: true }).click();
}

/** Px between the slid line and the lit tab's own 0.5 rem inset, left and width. */
const INK_OFF = `(() => {
  const row = document.querySelector('.tabs.inked');
  const ink = row.querySelector(':scope > span[aria-hidden="true"]');
  const lit = row.querySelector('[aria-selected="true"]');
  const inset = parseFloat(getComputedStyle(row).fontSize) * 0.5;
  return Math.max(Math.abs(ink.offsetLeft - lit.offsetLeft - inset), Math.abs(ink.offsetWidth - (lit.offsetWidth - 2 * inset)));
})()`;

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('hit points count down to the new value and glow; the tab line follows; the dice land on the total', async ({
    page,
  }) => {
    await openPaladin(page);
    const now = page.locator('section.hp .now');
    await expect(now).toHaveText(String(FULL_HP));

    await page.evaluate(WATCH_HP);
    await takeDamage(page, DAMAGE);
    await expect(now).toHaveText(String(FULL_HP - DAMAGE));
    await expect(page.locator('section.hp .flash.hurt')).toBeAttached();
    // On its way the number passed through values between the old and the new one, and only those.
    const seen = (await page.evaluate('window.hpSeen')) as number[];
    expect(seen.some((n) => n < FULL_HP && n > FULL_HP - DAMAGE)).toBe(true);
    expect(seen.every((n) => n <= FULL_HP && n >= FULL_HP - DAMAGE)).toBe(true);

    // The tab row's own line, placed under the lit tab after each switch.
    await expect(page.locator('.tabs.inked')).toBeAttached();
    for (const name of ['Spells', 'Inventory', 'Combat']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await page.waitForTimeout(SETTLED);
      expect(await page.evaluate(INK_OFF)).toBeLessThan(1);
    }

    // M8's press shrinks the button: a press held 1.5 px inside its edge ends outside it, and the click went to the
    // card around it (review of #120). src/press.ts hands it back to the button.
    const heal = await page.getByRole('button', { name: 'Heal', exact: true }).boundingBox();
    if (!heal) throw new Error('no Heal button');
    const middleY = heal.y + heal.height * HALF;
    await page.mouse.move(heal.x + EDGE_PX, middleY);
    await page.mouse.down();
    await page.waitForTimeout(PRESS_MS);
    await page.mouse.up();
    await expect(page.getByRole('dialog', { name: 'Heal' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Heal' })).toBeHidden();

    // The dice: a few numbers, then the real total (the die plus the halberd's bonus).
    await page.getByRole('button', { name: '+2 Halberd attack roll +8', exact: true }).click();
    const card = page.getByRole('region', { name: 'Dice roll' });
    await expect(card.locator('.total .landed')).toBeAttached();
    // A plain roll has one die, kept, so its text is the number alone.
    const die = Number(await card.locator('.die').first().textContent());
    await expect(card.locator('.total')).toHaveText(String(die + HALBERD_BONUS));
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the hit points jump at once without a glow, the tabs keep their own line, the dice show the total at once', async ({
    page,
  }) => {
    await openPaladin(page);
    await page.evaluate(WATCH_HP);
    await takeDamage(page, DAMAGE);
    await expect(page.locator('section.hp .now')).toHaveText(String(FULL_HP - DAMAGE));
    expect(await page.evaluate('window.hpSeen')).toEqual([FULL_HP - DAMAGE]);
    await expect(page.locator('section.hp .flash')).toHaveCount(0);

    await expect(page.locator('.tabs[role="tablist"]')).toBeVisible();
    await expect(page.locator('.tabs.inked')).toHaveCount(0);

    await page.getByRole('button', { name: '+2 Halberd attack roll +8', exact: true }).click();
    const card = page.getByRole('region', { name: 'Dice roll' });
    await expect(card.locator('.total .rolling')).toHaveCount(0);
    await expect(card.locator('.total .landed')).toHaveCount(0);
  });
});
