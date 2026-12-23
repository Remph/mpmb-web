// German writes 0,25 where English writes 0.25. MPMB's sheet keeps the point (its calculations and the filled PDF need
// it), so every place that shows one of its numbers has to turn it into a comma, and a place that forgets passes every
// other check. This walks a metric character through the German app and the print sheet and fails on any number with a
// decimal point.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

const STARTUP = 120_000;
const LAPTOP = { width: 1440, height: 900 };

/** Halves in every box that holds a measure, on top of the 0.25 kg potions the SRD paladin carries. */
const HALVES: Record<string, string> = {
  Speed: '10.5 m,\rFly 4.5 m',
  'Speed encumbered': '7.5 m',
  Vision: 'Darkvision 18 m; Blindsight 4.5 m',
  'Attack.1.Range': 'Melee, 1.5 m',
  // Greater Potion of Healing: MPMB rounds a weight it converts to three decimals.
  'Adventuring Gear Weight 2': '0.125',
  // Bless, a prepared spell.
  'P6.SSfront.spells.range.1': '4.5 m',
  'P4.AScomp.Comp.Desc.Name': 'Rex',
  'P4.AScomp.Comp.Use.Speed': '13.5 m',
  'P4.AScomp.Comp.Use.Senses': 'Tremorsense 2.5 m',
  'P4.AScomp.Comp.Use.Attack.1.Weapon': 'Bite',
  'P4.AScomp.Comp.Use.Attack.1.Range': 'Melee (1.5 m)',
  'Template.extras.AScomp': ',P4.AScomp.',
};

/** Where a number may keep its point: MPMB's English sentences, which the app shows as they are written. */
const RULE_TEXTS = [
  // Class features, species traits and feats, on screen and on paper.
  '.keep',
  // The one-line rules of a spell, in the spell list and in the print sheet's last column.
  '.spell .summary',
  '.spell-table td.small',
];

/**
 * Every text, box and spoken label on the page with a decimal point: "0.125", "10.5 m". Not "1.000" (German for a
 * thousand) and not a version ("5.2.1"). Try it:
 * https://regex101.com/?regex=%28%3F%3C%21%5B%5Cd.%5D%29%28%3F%3A0%5C.%5Cd%2B%7C%5Cd%2B%5C.%5Cd%7B1%2C2%7D%29%28%3F%21%5C.%3F%5Cd%29&flags=g&testString=0.125%20kg%2C%201.000%2C%20SRD%205.2.1
 * A string, not a function: this file is type-checked with Node's types, which have no DOM.
 */
const FIND_POINTS = `(() => {
  const point = /(?<![\\d.])(?:0\\.\\d+|\\d+\\.\\d{1,2})(?!\\.?\\d)/;
  const skipped = ${JSON.stringify(RULE_TEXTS.join(', '))};
  const found = [];
  const look = (text, element) => {
    if (text && point.test(text) && !element.closest(skipped)) found.push(text.replace(/\\s+/g, ' ').trim());
  };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) look(texts.currentNode.data, texts.currentNode.parentElement);
  for (const element of document.body.querySelectorAll('*')) {
    for (const name of ['aria-label', 'title', 'placeholder']) look(element.getAttribute(name), element);
    if (element.matches('input, textarea')) look(element.value, element);
  }
  return found;
})()`;

async function expectNoPoints(page: Page, where: string): Promise<void> {
  // Soft: one run names every place, not only the first.
  expect.soft(await page.evaluate(FIND_POINTS), `numbers with a decimal point: ${where}`).toEqual([]);
}

async function openInGerman(
  page: Page,
  character: Parameters<typeof currentCharacter>[0] = 'paladin8-warlock2',
  halves = HALVES,
): Promise<void> {
  const day = '2026-12-14T00:00:00.000Z';
  const data = currentCharacter(character);
  for (const [field, value] of Object.entries(halves)) data.fields[field] = { ...data.fields[field], value };
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [
      {
        meta: {
          id: 'german-paladin',
          name: 'Test Paladin',
          classes: 'Paladin 8, Warlock 2',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
        },
        data,
      },
    ],
  };
  // Only the first load: a test may switch to English later.
  await page.addInitScript("localStorage.getItem('mpmb-web.lang') ?? localStorage.setItem('mpmb-web.lang', 'de')");
  // The list of companions starts closed.
  await page.addInitScript("localStorage.setItem('mpmb-web.companionList', 'open')");
  await page.setViewportSize(LAPTOP);
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog').getByRole('button', { name: 'Einspielen', exact: true }).click();
  await page.getByRole('link', { name: 'Test Paladin' }).first().click();
  await expect(page.locator('.now').first()).toBeVisible({ timeout: STARTUP });
}

test('the German play view writes decimals with a comma', async ({ page }) => {
  await openInGerman(page);
  await expect(page.getByRole('button', { name: /^Bewegung 10,5 m/ })).toBeVisible();
  for (const tab of ['Kampf', 'Zauber', 'Inventar', 'Merkmale', 'Profil', 'Notizen']) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
    await expectNoPoints(page, tab);
  }

  await page.getByRole('tab', { name: 'Zauber' }).click();
  await expect(page.locator('.spell', { hasText: 'Bless' }).first()).toContainText('4,5 m');
  await page.getByRole('tab', { name: 'Inventar' }).click();
  await expect(page.getByText('4,95 kg von 105 kg').first()).toBeVisible();
  await expect(page.getByText('je 0,25 kg').first()).toBeVisible();

  await page.getByRole('button', { name: 'Rex' }).first().click();
  await expect(page.getByText('13,5 m')).toBeVisible();
  await expect(page.getByText('Tremorsense 2,5 m')).toBeVisible();
  await expectNoPoints(page, 'the companion');
});

test('the German boxes take a comma, and the sheet keeps its point', async ({ page }) => {
  await openInGerman(page);
  await page.getByRole('tab', { name: 'Inventar' }).click();
  const details = page.getByRole('button', { name: 'Gewicht und Ort von Potion of Healing', exact: true });
  await details.click();
  const weight = page.getByRole('textbox', { name: 'Gewicht von einem (kg)' });
  await expect(weight).toHaveValue('0,25');
  await expectNoPoints(page, 'the weight window');
  // The same number typed again, once with each sign, is no change.
  await weight.fill('0.25');
  await weight.blur();
  await expect(weight).toHaveValue('0,25');
  await weight.fill('viel');
  await weight.blur();
  await expect(weight).toHaveValue('0,25');
  await expect(page.getByText('4,95 kg von 105 kg').first()).toBeVisible();
  // Five potions, each half a kilogram instead of a quarter: MPMB's total goes up by 1.25 kg.
  await weight.fill('0,5');
  await weight.blur();
  await expect(page.getByText('6,20 kg von 105 kg').first()).toBeVisible();
  await expect(weight).toHaveValue('0,5');
  await page.keyboard.press('Escape');
  await expect(details).toHaveText('je 0,5 kg');

  await page.getByRole('button', { name: /^Bewegung 10,5 m/ }).click();
  const speed = page.getByRole('dialog').getByRole('textbox').first();
  await expect(speed).toHaveValue('10,5 m,\nFly 4,5 m');
  await expectNoPoints(page, 'the speed window');
  await speed.fill('10,5 m,\nFly 7,5 m');
  await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Bewegung 10,5 m,\s*Fly 7,5 m/ })).toBeVisible();
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();

  // English shows what the sheet holds: the points are still there.
  await page.evaluate("localStorage.setItem('mpmb-web.lang', 'en')");
  await page.reload();
  await expect(page.getByRole('button', { name: /10\.5 m,\s*Fly 7\.5 m/ })).toBeVisible({ timeout: STARTUP });
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await expect(page.getByRole('button', { name: /of Potion of Healing$/ }).filter({ hasText: 'kg' })).toHaveText(
    '0.5 kg each',
  );
});

test('the German print sheet writes decimals with a comma', async ({ page }) => {
  await openInGerman(page);
  // The gear comes with the last part of the sheet the engine sends.
  await page.getByRole('tab', { name: 'Inventar' }).click();
  await expect(page.getByText('je 0,25 kg').first()).toBeVisible();
  await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
  const sheet = page.locator('.print-sheet');
  const carried = sheet.locator('.part.inventory .carried');
  await expect(carried).toContainText('4,95 kg');
  await expect(carried).toContainText('von 105 kg');
  await expect(sheet.locator('.part.inventory .gear')).toContainText('0,25 kg');
  await expect(sheet.locator('.attacks')).toContainText('Melee, 1,5 m');
  await expectNoPoints(page, 'the print sheet');
});

test('the German Build screen writes decimals with a comma', async ({ page }) => {
  await openInGerman(page);
  await page.goto(`${page.url()}/build`);
  const rail = page.getByRole('navigation', { name: 'Schritte' });
  await rail.getByRole('button', { name: /Rüstung & Waffen/ }).click({ timeout: STARTUP });
  await expect(page.locator('.weapon').first()).toContainText('Melee, 1,5 m');
  await page.getByRole('button', { name: /^Adamantine Plate/ }).click();
  await expect(page.getByRole('dialog')).toContainText('32,5 kg');
  await expectNoPoints(page, 'the armour list');
  await page.keyboard.press('Escape');

  await rail.getByRole('button', { name: /Spezies/ }).click();
  // The SRD's Goliath moves 35 feet.
  await expect(page.getByText('Bewegungsrate 10,5 m').first()).toBeVisible();
  await expectNoPoints(page, 'the species list');
});

test('the German Build screen writes the range of a spell with a comma', async ({ page }) => {
  // The ranges here come from MPMB's spell list, not from the sheet; the wizard knows Burning Hands, a cone of 15 feet.
  await openInGerman(page, 'wizard10-evoker', {});
  await page.goto(`${page.url()}/build`);
  const rail = page.getByRole('navigation', { name: 'Schritte' });
  await rail.getByRole('button', { name: /Zauber/ }).click({ timeout: STARTUP });
  await expect(page.getByText('Selbst, 4,5-m cone').first()).toBeVisible();
});
