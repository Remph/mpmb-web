// What adds to an attack's damage beyond MPMB's Damage box: switches on the roll card, a 1 that counts as 3, and what
// heavy armour takes off a hit. The SRD reference paladin (+2 Halberd 1d10+4, plate), with words MPMB writes for SRD
// magic weapons under the attacks and two made-up feats.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

const LAPTOP = { width: 1440, height: 900 };
const SMALL_PHONE = { width: 320, height: 640 };
const TARGET = 44;

const TEXTS = {
  'Attack.1.Description': 'Heavy, Two-Handed; +2d6 Fire damage while ablaze; 1 or 2 on damage die are 3',
  'Attack.3.Weapon Selection': 'Test Longsword',
  'Attack.3.Weapon': 'test longsword',
  // MPMB works a row's damage out from these two boxes when the sheet opens.
  'BlueText.Attack.3.Damage Die': '1d8',
  'BlueText.Attack.3.Damage Bonus': '3',
  'Attack.3.Damage Type': 'Slashing',
  'Attack.3.Description': 'Versatile (1d10)',
  'Attack.4.Weapon Selection': 'Test Leaping Flame',
  'Attack.4.Weapon': 'test leaping flame',
  'BlueText.Attack.4.Damage Die': '2d8/2d8',
  'BlueText.Attack.4.Damage Bonus': '4',
  'Attack.4.Damage Type': 'Fire',
  'Attack.5.Weapon Selection': 'Test Lurking Blast',
  'Attack.5.Weapon': 'test lurking blast',
  'BlueText.Attack.5.Damage Die': '0/1d8',
  'BlueText.Attack.5.To Hit Bonus': '1',
  'Attack.5.Damage Type': 'Thunder',
  'Feat Name 2': 'Big Heavy Hitter',
  'Feat Description 2': 'I can add my Proficiency Bonus to the damage of weapons with the Heavy property.',
  'Feat Name 3': 'Thick Plates',
  'Feat Description 3':
    "While I'm wearing Heavy armor, any Bludgeoning, Piercing, and Slashing damage dealt to me by an attack is reduced by my Proficiency Bonus.",
};

async function openPaladin(page: Page): Promise<void> {
  const data = currentCharacter('paladin8-warlock2');
  Object.entries(TEXTS).forEach(([name, value]) => (data.fields[name] = { ...data.fields[name], value }));
  await openRestored(page, { id: 'extra-damage', name: 'Test Extra Damage', classes: 'Paladin 8, Warlock 2', data });
}

/** Every die from here on shows this number: a die is the drawn number's remainder, plus one (src/dice/dice.ts). */
const everyDie = (page: Page, shows: number) =>
  page.evaluate(`crypto.getRandomValues = (array) => array.fill(${shows - 1})`);

test('a switch on the roll card adds its dice, and the attack keeps it', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openPaladin(page);
  const card = page.getByRole('region', { name: 'Dice roll' });
  const total = card.locator('.total');
  // The feat's 4 counts from the start, the flames wait for the player.
  await everyDie(page, 5);
  await page.getByRole('button', { name: '+2 Halberd damage 1d10+8 Slashing' }).click();
  await expect(total).toHaveText('13');
  const flames = card.getByRole('button', { name: '+2d6 Fire while ablaze' });
  const feat = card.getByRole('button', { name: '+4 Big Heavy Hitter' });
  await expect(flames).toHaveAttribute('aria-pressed', 'false');
  await expect(feat).toHaveAttribute('aria-pressed', 'true');

  await flames.click();
  await expect(total).toHaveText('23');
  await expect(card.locator('.line')).toContainText('13 Slashing + 10 Fire');
  await feat.click();
  await expect(total).toHaveText('19');
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: '+2 Halberd damage 1d10+2d6+4 Slashing' })).toBeVisible();

  // After the attack roll the switches stand there too, and the damage button follows them. A critical hit doubles
  // the flames, not the feat's bonus.
  await everyDie(page, 20);
  await page.getByRole('button', { name: '+2 Halberd attack roll +8', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Critical damage 2d10+4d6+4' })).toBeVisible();
  await feat.click();
  await everyDie(page, 1);
  await card.getByRole('button', { name: 'Critical damage 2d10+4d6+8' }).click();
  // Six dice that show 1 count as 3 each.
  await expect(total).toHaveText('26');
  await expect(card.locator('.die.raised')).toHaveCount(6);
  await expect(card.locator('.line')).toContainText('1 and 2 count as 3');
});

test('a versatile weapon in two hands takes a new roll, and a leaping cantrip has two', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openPaladin(page);
  const card = page.getByRole('region', { name: 'Dice roll' });
  await everyDie(page, 6);
  await page.getByRole('button', { name: 'Test Longsword damage 1d8+3 Slashing' }).click();
  await expect(card.locator('.total')).toHaveText('9');
  await card.getByRole('button', { name: '1d10 Two hands' }).click();
  // The roll on the card stays as it was thrown.
  await expect(card.locator('.line')).toHaveText('1d8+3');
  await everyDie(page, 10);
  await card.getByRole('button', { name: 'Damage 1d10+3' }).click();
  await expect(card.locator('.total')).toHaveText('13');

  await everyDie(page, 2);
  await page.getByRole('button', { name: 'Test Leaping Flame damage 2d8 Fire' }).click();
  await expect(card.locator('.total')).toHaveText('4');
  await page.getByRole('button', { name: 'Test Leaping Flame damage 2d8+4 Fire' }).click();
  await expect(card.locator('.total')).toHaveText('8');

  // Nothing is added to the hit: a critical hit doesn't double what comes later, when the target moves.
  await everyDie(page, 20);
  await page.getByRole('button', { name: /^Test Lurking Blast attack roll/ }).click();
  await expect(card.getByRole('button', { name: 'Damage 1d8', exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: /Critical damage/ })).toHaveCount(0);
});

test('heavy armour takes its bonus off a hit when ticked, and says so in the defences', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openPaladin(page);
  await expect(page.getByRole('list', { name: 'Damage reduction' })).toHaveText(
    '−4 bludgeoning, piercing, slashing from attacks',
  );
  const hp = page.locator('.numbers .now');
  const full = Number(await hp.textContent());
  const pad = page.getByRole('dialog', { name: 'Take damage' });
  const tick = pad.getByRole('checkbox', { name: '−4 from an attack' });
  const display = pad.getByRole('status', { name: 'Amount' });

  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  await page.keyboard.type('15');
  await tick.check();
  await expect(display).toHaveText('15 − 4 = 11');
  await pad.getByRole('button', { name: 'Take damage' }).click();
  await expect(hp).toHaveText(String(full - 11));

  // The next hit starts without it: a fall or a fire is no attack. A small hit never heals.
  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  await expect(tick).not.toBeChecked();
  await page.keyboard.type('3');
  await tick.check();
  await expect(display).toHaveText('3 − 4 = 0');
  await pad.getByRole('button', { name: 'Take damage' }).click();
  await expect(pad).toBeHidden();
  await expect(hp).toHaveText(String(full - 11));
});

test('the switches fit on the smallest phone in German', async ({ page }) => {
  await page.setViewportSize(SMALL_PHONE);
  await page.addInitScript("localStorage.setItem('mpmb-web.lang', 'de')");
  await openPaladin(page);
  await page.getByRole('button', { name: 'Schaden +2 Halberd 1d10+8 Slashing' }).click();
  const card = page.getByRole('region', { name: 'Würfelwurf' });
  await card.getByRole('button', { name: '+2d6 Fire while ablaze' }).click();
  const small = await card.getByRole('button').evaluateAll(
    (buttons, target) =>
      buttons
        .filter((b) => {
          const { width, height } = b.getBoundingClientRect();
          return width < target || height < target || b.scrollWidth > b.clientWidth + 1;
        })
        .map((b) => b.textContent.trim()),
    TARGET,
  );
  expect(small).toEqual([]);
  expect(await page.evaluate('document.documentElement.scrollWidth - innerWidth')).toBe(0);
});
