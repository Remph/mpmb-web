// The app's own Print on the SRD reference wizard: the
// rest of a spell list names its list, the Spells may follow the Features on the same sheet with their title kept
// on the first list, the Scholar's pointer to the PDF's "Choose Feature" button stays off paper, the top row's
// values line up, and the page size is left to the print dialog. Where the pages break is checked by printing
// (on paper); this checks the sheet the browser is handed.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { CURRENT_SHEET, currentCharacter } from './reference.ts';

const STARTUP = 120_000;
const LAPTOP = { width: 1440, height: 900 };
/** The top row's boxes: armour class, initiative, speed, proficiency, spell save DC, passive perception, tick. */
const TOP_ROW_MIN = 5;

/** The smallest picture there is: one see-through pixel. */
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

async function openWizard(page: Page, portrait = ''): Promise<void> {
  const day = '2026-12-14T00:00:00.000Z';
  const character = currentCharacter('wizard10-evoker');
  const backup = {
    format: 'mpmb-web-backup',
    version: 1,
    created: day,
    sheet: CURRENT_SHEET,
    characters: [
      {
        meta: {
          id: 'print-wizard',
          name: 'Test Print Wizard',
          classes: 'Wizard 10',
          species: '',
          addOns: { files: [], manual: false },
          created: day,
          updated: day,
        },
        data: portrait ? { ...character, images: { portrait: { src: portrait } } } : character,
      },
    ],
  };
  await page.goto('./');
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('dialog', { name: 'Restore backup?' }).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('link', { name: 'Test Print Wizard' }).first().click();
  await expect(page.locator('.now').first()).toBeVisible({ timeout: STARTUP });
}

test('the print sheet names continued spell lists and leaves screen-only notes out', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  // A string, not a function: this file is type-checked with Node's types, which have no `window`.
  await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
  const sheet = page.locator('.print-sheet');
  await expect(sheet.locator('.part.spells')).toHaveCount(1);

  // 07: every spell table has the same fixed columns.
  const layouts = (await page.evaluate(
    "[...document.querySelectorAll('.print-sheet .spell-table')].map((table) => getComputedStyle(table).tableLayout)",
  )) as string[];
  expect(layouts.length).toBeGreaterThan(1);
  expect(new Set(layouts)).toEqual(new Set(['fixed']));

  // 08: the rest of a list repeats the list's name with its column titles; the list's start has none.
  await expect(sheet.locator('.spell-table.more thead .continued')).toContainText(['Evoker Spells, continued']);
  await expect(sheet.locator('.list-start thead .continued')).toHaveCount(0);

  // 10: the Spells may start under the Features; their title stays with the first list's start.
  await expect(sheet.locator('.part.spells > .source').first().locator('.list-start .part-title')).toContainText(
    'Spells',
  );
  await expect(sheet.locator('.part.spells')).toHaveCSS('break-before', 'auto');
  await expect(sheet.locator('.part.features')).not.toHaveCSS('break-before', 'auto');

  // 12: MPMB's 'Select option with "Choose Feature"' points at a PDF button; the paper leaves it out.
  await expect(sheet.locator('.part.features')).toContainText('Scholar');
  await expect(sheet.locator('.part.features')).not.toContainText('Select option with');

  await page.evaluate("window.dispatchEvent(new Event('afterprint'))");
  await expect(sheet).toHaveCount(0);
});

test('the top row keeps its values level when a German label takes two lines', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  // Strings, not functions: this file is type-checked with Node's types, which have no DOM.
  await page.evaluate("localStorage.setItem('mpmb-web.lang', 'de')");
  await page.reload();
  await expect(page.locator('.now').first()).toBeVisible({ timeout: STARTUP });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
  await expect(page.locator('.print-sheet .numbers')).toContainText('Passive Wahrnehmung');
  const bottoms = (await page.evaluate(
    "[...document.querySelectorAll('.print-sheet .numbers dd')].map((dd) => Math.round(dd.getBoundingClientRect().bottom))",
  )) as number[];
  expect(bottoms.length).toBeGreaterThanOrEqual(TOP_ROW_MIN);
  // The tick box (last) is shorter than a number: the numbers share one bottom line.
  const numbers = bottoms.slice(0, -1);
  expect(Math.max(...numbers) - Math.min(...numbers)).toBeLessThanOrEqual(1);
});

test('the paper keeps its own colours, whatever theme the screen shows', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await page.addInitScript(() => localStorage.setItem('mpmb-web.look', '{"theme":"campfire","mode":"dark"}'));
  await openWizard(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'campfire');
  await page.emulateMedia({ media: 'print' });
  await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
  const features = page.locator('.print-sheet .part.features');
  // The print sheet's --p-accent; Campfire's own accent at night is a pale orange, unreadable on white paper.
  const purple = 'rgb(61, 50, 144)';
  await expect(features.locator('h3').first()).toHaveCSS('border-bottom-color', purple);
  await expect(features.locator('.usage').first()).toHaveCSS('color', purple);
  // An outlined box on paper: as inline text, a line's end would cut it in two.
  await expect(features.locator('.usage').first()).toHaveCSS('display', 'inline-block');
});

test('the sheet is drawn while the browser holds the page still for printing', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  // Chrome pauses the page before it tells it about the print: a Trusted Types callback throws then, and nothing new
  // loads. Firefox does neither, so the callback is made to throw here, and the picture is asked for at once.
  await page.addInitScript(`
    window.printCalls = { before: 0, during: 0 };
    let printing = false;
    window.addEventListener('beforeprint', () => (printing = true), true);
    Object.defineProperty(window, 'trustedTypes', {
      value: {
        createPolicy: (name, rules) => ({
          createHTML: (html) => {
            printCalls[printing ? 'during' : 'before'] += 1;
            if (printing) throw new Error('The provided callback is no longer runnable.');
            return rules.createHTML(html);
          },
        }),
      },
    });
  `);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openWizard(page, PIXEL);
  const drawn = (await page.evaluate(`(() => {
    window.dispatchEvent(new Event('beforeprint'));
    const pictures = [...document.querySelectorAll('.print-sheet img')];
    return {
      parts: document.querySelectorAll('.print-sheet .part').length,
      pictures: pictures.map((picture) => picture.complete && picture.naturalWidth > 0),
      calls: printCalls,
    };
  })()`)) as { parts: number; pictures: boolean[]; calls: { before: number; during: number } };
  expect(errors).toEqual([]);
  // The stand-in is really the one the app draws with.
  expect(drawn.calls.before).toBeGreaterThan(0);
  expect(drawn.calls.during).toBe(0);
  expect(drawn.parts).toBeGreaterThan(1);
  // Beside the name and in the Profile part.
  expect(drawn.pictures).toEqual([true, true]);
});

test('the fonts of the sheet are there before it prints', async ({ page }) => {
  // Chrome loads no font file while it prints, so a letter only the paper shows would come out in another font.
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  const missing = `[400, 700, 800].filter((weight) =>
    !document.fonts.check(weight + ' 1em "Atkinson Hyperlegible Next"', 'a\u0160'))`;
  await expect.poll(() => page.evaluate(missing)).toEqual([]);
});

test('a spell list looks the same from its first row to its last', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  await page.emulateMedia({ media: 'print' });
  await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
  // The spells may still be on their way from the engine.
  await expect(page.locator('.print-sheet .part.spells')).toHaveCount(1);
  // Where only some cells keep their colours on paper, Firefox prints the grey text of the others black.
  const adjust = (await page.evaluate(
    "[...document.querySelectorAll('.print-sheet .spell-table td')].map((cell) => getComputedStyle(cell).printColorAdjust)",
  )) as string[];
  expect(adjust.length).toBeGreaterThan(1);
  expect(new Set(adjust)).toEqual(new Set(['exact']));
  // The rest of a list begins with two hidden title rows whose line lies on the start's last line, not under it.
  const gaps = (await page.evaluate(`[...document.querySelectorAll('.print-sheet .spell-table.more')].map((rest) => {
    const start = rest.previousElementSibling.getBoundingClientRect().bottom;
    return rest.querySelector('tbody').getBoundingClientRect().top - start;
  })`)) as number[];
  expect(gaps.length).toBeGreaterThan(0);
  for (const gap of gaps) expect(Math.abs(gap)).toBeLessThan(0.3);
});

test('the paper size is left to the print dialog', async ({ page }) => {
  await page.goto('./');
  const sizes = (await page.evaluate(
    '[...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].filter((rule) => rule instanceof CSSPageRule).map((rule) => rule.style.size))',
  )) as string[];
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.every((size) => size === '')).toBe(true);
});
