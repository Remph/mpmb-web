// The Defences card under the tiles, an effect's "More changes", the unnamed quick change and an attack mark for
// one weapon, on the SRD reference paladin: +2 Halberd +8 / 1d10+4, resistant to Cold, immune to Charmed.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { kept } from './kept.ts';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

/** Loading MPMB's scripts in a fresh browser takes a while. */
const STARTUP = 120_000;
const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const AC_BONUS = 2;

async function openPaladin(page: Page): Promise<void> {
  await page.setViewportSize(LAPTOP);
  await openRestored(page, {
    id: 'defences-paladin',
    name: 'Test Defences Paladin',
    classes: 'Paladin 8, Warlock 2',
    data: currentCharacter('paladin8-warlock2'),
  });
}

/** Waits until the sheet has saved what the last tap changed. */
const settled = (page: Page) => expect(page.locator('.top .status:not(.busy)')).toBeVisible();

test('the defences sit under the tiles, and only there', async ({ page }) => {
  await openPaladin(page);
  const defences = page.getByRole('region', { name: 'Defences' });
  await expect(defences.getByRole('list', { name: 'Resistances' })).toHaveText('Cold');
  await expect(defences.getByRole('list', { name: 'Immunities' })).toHaveText('Charmed');
  // Right under the tiles, before Right now.
  const now = page.locator('section[aria-labelledby=now-title]');
  const [cardBox, nowBox, tilesBox] = await Promise.all([
    defences.boundingBox(),
    now.boundingBox(),
    page.getByRole('button', { name: /^Armour class \d/ }).boundingBox(),
  ]);
  expect((cardBox?.y ?? 0) > (tilesBox?.y ?? 0)).toBe(true);
  expect((cardBox?.y ?? 0) < (nowBox?.y ?? 0)).toBe(true);

  await page.getByRole('tab', { name: 'Features', exact: true }).click();
  // Senses and proficiencies share one card, a row for each kind.
  const known = page.getByRole('region', { name: 'Proficiencies' });
  await expect(known.getByRole('list', { name: 'Senses' })).toHaveText(/^Darkvision/);
  await expect(known.getByRole('list', { name: 'Armour' }).getByRole('listitem')).toHaveText([
    'Light',
    'Medium',
    'Heavy',
    'Shields',
  ]);
  await expect(page.getByRole('heading', { name: 'Resistances' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Immunities' })).toHaveCount(0);
});

test('a condition goes on in the window and comes off with a tap on its tile', async ({ page }) => {
  await openPaladin(page);
  const card = page.locator('section[aria-labelledby=now-title]');
  const add = card.getByRole('button', { name: 'Add condition' });
  await add.click();
  const window = page.getByRole('dialog', { name: 'Conditions' });
  const poisoned = window.getByRole('button', { name: 'Poisoned', exact: true });
  await expect(poisoned).toHaveAttribute('aria-pressed', 'false');
  await poisoned.click();
  await expect(poisoned).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  const tile = card.getByRole('button', { name: 'Remove Poisoned' });
  await tile.focus();
  await page.keyboard.press('Enter');
  await expect(tile).toHaveCount(0);
  // The tile is gone: the keyboard goes on from the button beside the title, not from the top of the page.
  await expect(add).toBeFocused();

  // The reaction: ready until it is used, and a tap gives it back.
  const reaction = card.getByRole('button', { name: 'Reaction used' });
  await expect(reaction).toContainText('Ready');
  await reaction.click();
  await expect(reaction).toHaveAttribute('aria-pressed', 'true');
  await expect(reaction).toContainText('Used');
  // Spent, so it looks like the other tile that is off, not like something chosen.
  await page.mouse.move(0, 0);
  const off = await page.evaluate("getComputedStyle(document.querySelector('.now-tile.gold')).backgroundColor");
  await expect(reaction).toHaveCSS('background-color', String(off));
  await reaction.click();
  await expect(reaction).toContainText('Ready');
});

test('taking a condition off leaves the page where it is, also when "+ Condition" is above the screen', async ({
  page,
}) => {
  await openPaladin(page);
  await page.setViewportSize(PHONE);
  const card = page.locator('section[aria-labelledby=now-title]');
  const add = card.getByRole('button', { name: 'Add condition' });
  await add.click();
  // Two, so the hit point strip above keeps its line of names, and with it its height.
  const window = page.getByRole('dialog', { name: 'Conditions' });
  await window.getByRole('button', { name: 'Frightened', exact: true }).click();
  await window.getByRole('button', { name: 'Poisoned', exact: true }).click();
  await page.keyboard.press('Escape');
  const tile = card.getByRole('button', { name: 'Remove Poisoned' });
  await expect(tile).toBeVisible();
  await settled(page);

  // Scrolled until the tile is on the screen and the card's head is not. As a string: this file has no page types.
  await page.evaluate(
    "window.scrollBy(0, document.querySelector('section[aria-labelledby=now-title] .plus').getBoundingClientRect().bottom + 1)",
  );
  await expect(add).not.toBeInViewport();
  const top = await page.evaluate('window.scrollY');
  // Straight on the element: Playwright's own click would first scroll the tile from under the hit point strip. With the
  // focus, as after a real press: closing the window left it on "+ Condition", where a second focus moves nothing.
  await page.evaluate(
    `{ const tile = document.querySelector('[aria-label="Remove Poisoned"]'); tile.focus({ preventScroll: true }); tile.click(); }`,
  );
  await expect(tile).toHaveCount(0);
  await expect(add).toBeFocused();
  expect(await page.evaluate('window.scrollY')).toBe(top);
});

test("an effect's to hit raises the halberd's attack and takes it back", async ({ page }) => {
  await openPaladin(page);
  const card = page.locator('section[aria-labelledby=now-title]');
  await card.getByRole('button', { name: '+ Effect' }).click();
  const window = page.getByRole('dialog', { name: 'Effects' });
  await window.getByLabel('Name').fill('Made-up Song');
  const fold = window.locator('fieldset details');
  await fold.getByText('More changes', { exact: true }).click();
  await fold.getByRole('button', { name: 'To hit, weapon attacks: More' }).click();
  await fold.getByRole('button', { name: 'To hit, weapon attacks: More' }).click();
  await expect(fold.locator('summary')).toHaveText('More changes (1 set)');
  await window.getByRole('button', { name: 'Apply' }).click();

  const song = card.getByRole('button', { name: 'Made-up Song' });
  await song.click();
  await expect(song).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '+2 Halberd attack roll +10', exact: true })).toBeVisible();
  await expect(song).toContainText('to hit +2');
  await settled(page);
  await song.click();
  await expect(song).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: '+2 Halberd attack roll +8', exact: true })).toBeVisible();
});

test("an effect's speed counts for the encumbered speed too, and both come back", async ({ page }) => {
  await openPaladin(page);
  const card = page.locator('section[aria-labelledby=now-title]');
  await card.getByRole('button', { name: '+ Effect' }).click();
  const quick = page.getByRole('dialog', { name: 'Effects' }).locator('details.quick');
  await quick.getByText('Quick change', { exact: true }).click();
  await quick.getByRole('button', { name: 'Speed: More' }).click();
  await quick.getByRole('button', { name: 'Speed: More' }).click();
  await quick.getByRole('button', { name: 'Switch on now' }).click();

  const window = page.getByRole('dialog', { name: 'Speed' });
  const expectSpeeds = async (speed: string, encumbered: string) => {
    await page.getByRole('button', { name: `Speed ${speed}, change`, exact: true }).click();
    await expect(window.getByRole('textbox', { name: 'Encumbered' })).toHaveValue(encumbered);
    await window.getByRole('button', { name: 'Cancel' }).click();
    await expect(window).toHaveCount(0);
  };
  await expectSpeeds('12 m', '9 m');
  await settled(page);
  await card.getByRole('button', { name: 'Quick change' }).click();
  await expectSpeeds('9 m', '6 m');
});

test('a quick change raises the AC at once and is gone once tapped off', async ({ page }) => {
  await openPaladin(page);
  const armorClass = page.getByRole('button', { name: /^Armour class \d/ });
  const ac = Number((await armorClass.locator('.v').innerText()).match(/\d+/)?.[0]);
  const card = page.locator('section[aria-labelledby=now-title]');
  await card.getByRole('button', { name: '+ Effect' }).click();
  const window = page.getByRole('dialog', { name: 'Effects' });
  const quick = window.locator('details.quick');
  await quick.getByText('Quick change', { exact: true }).click();
  await expect(quick.getByRole('button', { name: 'Switch on now' })).toBeDisabled();
  await quick.getByRole('button', { name: 'AC bonus: More' }).click();
  await quick.getByRole('button', { name: 'AC bonus: More' }).click();
  await quick.getByRole('button', { name: 'Switch on now' }).click();
  await expect(window).toHaveCount(0);

  const chip = card.getByRole('button', { name: 'Quick change' });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toContainText('AC +2');
  await expect(armorClass.locator('.v')).toContainText(String(ac + AC_BONUS));
  // One at a time: the window says so while this one is on.
  await card.getByRole('button', { name: 'Change effects' }).click();
  await window.locator('details.quick').getByText('Quick change', { exact: true }).click();
  await expect(window.getByRole('button', { name: 'Switch on now' })).toBeDisabled();
  await expect(window.getByText('A quick change is on already.', { exact: false })).toBeVisible();
  await window.getByRole('button', { name: 'Cancel' }).click();
  await settled(page);

  await chip.click();
  await expect(chip).toHaveCount(0);
  // Its tile is gone too: the keyboard goes on from the button that adds one.
  await expect(card.getByRole('button', { name: '+ Effect' })).toBeFocused();
  await expect(armorClass.locator('.v')).toHaveText(String(ac));
  await settled(page);
  // Not in the window's list either.
  await card.getByRole('button', { name: '+ Effect' }).click();
  await expect(window.locator('fieldset')).toHaveCount(1);
  await expect(window.getByLabel('Name')).toHaveValue('');
});

test('"Only +2 Halberd" marks that weapon alone', async ({ page }) => {
  await openPaladin(page);
  const halberd = page.getByRole('button', { name: /^\+2 Halberd attack roll \+8/ });
  const breath = page.getByRole('button', { name: /^Breath Weapon attack roll/ });
  await halberd.click();
  const dice = page.getByRole('region', { name: 'Dice roll' });
  await dice.getByRole('button', { name: 'Mark +2 Halberd attack roll with advantage or disadvantage' }).click();
  const window = page.getByRole('dialog', { name: 'All attack rolls' });
  await expect(window.getByRole('button', { name: 'All attacks' })).toHaveAttribute('aria-pressed', 'true');
  await window.getByRole('button', { name: 'Only +2 Halberd' }).click();
  // Marking one weapon, the window is named after it and says the mark is the app's, not the PDF's one box.
  const only = page.getByRole('dialog', { name: '+2 Halberd attack roll' });
  await expect(only.getByText('Counts for +2 Halberd only', { exact: false })).toBeVisible();
  await expect(only.getByText('like the PDF’s single box', { exact: false })).toHaveCount(0);
  await only.getByRole('button', { name: 'Advantage', exact: true }).click();
  await expect(only).toHaveCount(0);

  await expect(halberd).toHaveAccessibleName('+2 Halberd attack roll +8, advantage');
  await expect(halberd.locator('.edge')).toHaveText('▲ advantage');
  await expect(breath.locator('.edge')).toHaveCount(0);
  // The roll uses it: two dice, the higher counts.
  await halberd.click();
  await expect(dice.locator('.die')).toHaveCount(2);
  // Kept after a reload, for that weapon only.
  await kept(page, '"weaponEdges"');
  await page.reload();
  await expect(halberd.locator('.edge')).toHaveText('▲ advantage', { timeout: STARTUP });
  await expect(breath.locator('.edge')).toHaveCount(0);
});
