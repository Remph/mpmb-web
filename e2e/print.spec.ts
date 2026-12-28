// The app's own Print on the SRD reference wizard: what stands where, that the colours are the paper's own, and that
// the browser can draw it all while it holds the page still. Where the pages break is checked by printing (on paper);
// this checks the sheet the browser is handed.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

const STARTUP = 120_000;
const LAPTOP = { width: 1440, height: 900 };
/** The top row's boxes: armour class, initiative, speed, proficiency, spell save DC, passive perception, tick. */
const TOP_ROW_MIN = 5;

/** The smallest picture there is: one see-through pixel. */
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

async function openWizard(page: Page, portrait = '', typed: Record<string, string> = {}): Promise<void> {
  const character = currentCharacter('wizard10-evoker');
  for (const [field, value] of Object.entries(typed)) character.fields[field] = { ...character.fields[field], value };
  await openRestored(page, {
    id: 'print-wizard',
    name: 'Test Print Wizard',
    classes: 'Wizard 10',
    data: portrait ? { ...character, images: { portrait: { src: portrait } } } : character,
  });
}

const beforePrint = "window.dispatchEvent(new Event('beforeprint'))";
const afterPrint = "window.dispatchEvent(new Event('afterprint'))";

test('the print sheet has its parts in the order of play and leaves screen-only notes out', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  // A string, not a function: this file is type-checked with Node's types, which have no `window`.
  await page.evaluate(beforePrint);
  const sheet = page.locator('.print-sheet');
  await expect(sheet.locator('.part.spells')).toHaveCount(1);
  await expect(sheet.locator('.part .part-title')).toContainText([
    'Features',
    'Ready today',
    'Inventory',
    'Notes',
    'Notes',
    'Profile',
  ]);

  // MPMB's 'Select option with "Choose Feature"' points at a PDF button; the paper leaves it out.
  await expect(sheet.locator('.part.features')).toContainText('Scholar');
  await expect(sheet.locator('.part.features')).not.toContainText('Select option with');

  await page.evaluate(afterPrint);
  await expect(sheet).toHaveCount(0);
});

test("the sheet's own notes print, with the features MPMB writes there", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page, '', {
    'Extra.Notes': '#◆ Quickened Spell# (Metamagic Option) #[2 Sorcery Points]#\rA Bonus Action instead of an action.',
  });
  await page.evaluate(beforePrint);
  const notes = page.locator('.print-sheet .part.notes');
  await expect(notes.first().locator('.part-title')).toContainText(/^\s*Notes\s/);
  await expect(notes.first()).toContainText('Quickened Spell');
  await expect(notes.first()).toContainText('A Bonus Action instead of an action.');
  // Behind them the notes pages, by the names their tabs have in the app.
  await expect(notes.nth(1).locator('.part-title')).toContainText('Notes page 1');
});

test('Ready today puts what can be cast first, and its switch gives the plain list', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  // window.print() would wait for a dialog the test can't answer: it fires the browser's two events instead, and the
  // test looks at the sheet in between.
  await page.evaluate("window.print = () => window.dispatchEvent(new Event('beforeprint'))");
  const openWindow = async () => {
    await page.getByRole('button', { name: /^☰/ }).click();
    await page.getByRole('button', { name: /^Print/ }).click();
    return page.getByRole('dialog', { name: 'Print' });
  };
  const sheet = page.locator('.print-sheet');

  let printWindow = await openWindow();
  const ready = printWindow.getByRole('checkbox', { name: /^Ready today/ });
  await expect(ready).toBeChecked();
  // It says how the spells print, so without them there is nothing to choose.
  await printWindow.getByRole('checkbox', { name: /^Spells/ }).uncheck();
  await expect(ready).toBeDisabled();
  await printWindow.getByRole('checkbox', { name: /^Spells/ }).check();
  await printWindow.getByRole('button', { name: 'Print …' }).click();

  const spells = sheet.locator('.part.spells');
  await expect(spells.locator('.part-title')).toContainText('Ready today');
  await expect(spells).toHaveCSS('break-before', 'page');
  // Cantrips and what the Tiefling always has ready stand on top, a spell still to prepare below the line.
  await expect(spells.locator('.large .ready', { hasText: 'Ray of Frost' })).toHaveCount(1);
  await expect(spells.locator('.large .ready', { hasText: 'False Life' })).toHaveCount(1);
  await expect(spells.locator('.large')).not.toContainText('Burning Hands');
  await expect(spells.locator('.waiting .spell', { hasText: 'Burning Hands' }).locator('.box')).toHaveCount(1);
  await page.evaluate(afterPrint);

  printWindow = await openWindow();
  await printWindow.getByRole('checkbox', { name: /^Ready today/ }).uncheck();
  await printWindow.getByRole('button', { name: 'Print …' }).click();
  await expect(spells.locator('.part-title')).toContainText('Spells');
  await expect(spells).toHaveCSS('break-before', 'auto');
  await expect(spells.locator('.waiting')).toHaveCount(0);
  await expect(spells.locator('.spell', { hasText: 'Burning Hands' })).toHaveCount(1);
  await page.evaluate(afterPrint);

  // The browser's own print (Ctrl+P) prints what the window last printed.
  await page.evaluate(beforePrint);
  await expect(spells.locator('.part-title')).toContainText('Spells');
});

test('the top row keeps its values level when a German label takes two lines', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page);
  // Strings, not functions: this file is type-checked with Node's types, which have no DOM.
  await page.evaluate("localStorage.setItem('mpmb-web.lang', 'de')");
  await page.reload();
  await expect(page.locator('.now').first()).toBeVisible({ timeout: STARTUP });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(beforePrint);
  await expect(page.locator('.print-sheet .numbers')).toContainText('Passive Wahrnehmung');
  const bottoms = (await page.evaluate(
    "[...document.querySelectorAll('.print-sheet .numbers dd')].map((dd) => Math.round(dd.getBoundingClientRect().bottom))",
  )) as number[];
  expect(bottoms.length).toBeGreaterThanOrEqual(TOP_ROW_MIN);
  // The last one is a box to tick, not a number.
  const numbers = bottoms.slice(0, -1);
  expect(Math.max(...numbers) - Math.min(...numbers)).toBeLessThanOrEqual(1);
});

test('a long name and many speeds push nothing off the paper', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openWizard(page, PIXEL, {
    'PC Name': 'Lady Philippa Augusta Wilhelmina of the Seven Lighthouses the Younger',
    Speed: '9 m\rFly 18 m\rClimb 9 m\rSwim 9 m',
  });
  await page.emulateMedia({ media: 'print' });
  // The width of an A4 sheet between its margins.
  await page.addStyleTag({ content: '.print-sheet { width: 190mm; box-sizing: border-box; }' });
  await page.evaluate(beforePrint);
  await expect(page.locator('.print-sheet .numbers .speed dd')).toHaveText(/^9 m\s+Fly 18 m\s+Climb 9 m\s+Swim 9 m$/);
  const box = async (selector: string) => {
    const found = await page.locator(`.print-sheet ${selector}`).boundingBox();
    expect(found, selector).not.toBeNull();
    return found!;
  };
  const sheet = await box('.main');
  const name = await box('h1');
  // The name once stood above the sheet's upper edge, where the paper cuts it off.
  expect(name.y).toBeGreaterThanOrEqual(sheet.y);
  expect(name.y + name.height).toBeLessThanOrEqual((await box('.numbers')).y);
  // The last box of the row: the spell save DC and passive perception stand before it.
  const last = await box('.numbers .tick');
  expect(last.x + last.width).toBeLessThanOrEqual(sheet.x + sheet.width + 1);
});

test('the paper keeps its own colours, whatever theme the screen shows', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await page.addInitScript(() => localStorage.setItem('mpmb-web.look', '{"theme":"campfire","mode":"dark"}'));
  await openWizard(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'campfire');
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(beforePrint);
  // The spells may still be on their way from the engine.
  await expect(page.locator('.print-sheet .part.spells')).toHaveCount(1);
  // The print sheet's --p-accent; Campfire's own accent at night is a pale orange, unreadable on white paper.
  const purple = 'rgb(75, 63, 160)';
  const features = page.locator('.print-sheet .part.features');
  await expect(features.locator('h3').first()).toHaveCSS('color', purple);
  await expect(features.locator('.usage').first()).toHaveCSS('color', purple);
  // Each kind of defence has its colour, also where RichText or the theme brings one of its own.
  await expect(page.locator('.print-sheet .sense')).toHaveCSS('color', 'rgb(13, 103, 103)');
  await expect(page.locator('.print-sheet .resist')).toHaveCSS('color', 'rgb(163, 36, 59)');
  // Where only some places keep their colours on paper, Firefox prints the grey text of the others black.
  const adjust = (await page.evaluate(
    "[...document.querySelectorAll('.print-sheet *')].map((element) => getComputedStyle(element).printColorAdjust)",
  )) as string[];
  expect(new Set(adjust)).toEqual(new Set(['exact']));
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
  // Chrome loads no font file while it prints, so a letter only the paper shows would come out in another font. The
  // headings' letters are on screen in one theme only, and not in this one.
  await page.setViewportSize(LAPTOP);
  await page.addInitScript(() => localStorage.setItem('mpmb-web.look', '{"theme":"purple","mode":"light"}'));
  await openWizard(page);
  const fonts = [
    ...[400, 700, 800].map((weight) => `${weight} 1em "Atkinson Hyperlegible Next"`),
    '900 1em "Recursive Variable"',
  ];
  const missing = `${JSON.stringify(fonts)}.filter((font) => !document.fonts.check(font, 'a\u0160'))`;
  await expect.poll(() => page.evaluate(missing)).toEqual([]);
});

test.describe('before the print sheet is loaded', () => {
  // The service worker would answer in place of the network.
  test.use({ serviceWorkers: 'block' });
  /** The print sheet's script; its stylesheet isn't in it. */
  const SCRIPT = /\/assets\/PrintSheet-[^/]*\.js$/;

  test("Ctrl+P says to print again instead of giving an empty page, and the app's Print waits", async ({ page }) => {
    await page.setViewportSize(LAPTOP);
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(SCRIPT, async (route) => {
      await arrived;
      await route.continue();
    });
    await openWizard(page);
    const note = page.getByText('The print layout isn’t loaded yet.');
    await expect(note).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await page.evaluate(beforePrint);
    await expect(note).toBeVisible();
    await page.evaluate(afterPrint);
    await page.emulateMedia({ media: 'screen' });

    await page.evaluate("window.print = () => window.dispatchEvent(new Event('beforeprint'))");
    await page.getByRole('button', { name: /^☰/ }).click();
    await page.getByRole('button', { name: /^Print/ }).click();
    await page.getByRole('dialog', { name: 'Print' }).getByRole('button', { name: 'Print …' }).click();
    const sheet = page.locator('.print-sheet');
    await expect(sheet).toHaveCount(0);
    arrive();
    await expect(sheet.locator('.part.features')).toHaveCount(1);
    await expect(note).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Print' })).toHaveCount(0);
  });

  test("the print window says when the sheet can't be loaded", async ({ page }) => {
    await page.setViewportSize(LAPTOP);
    await page.route(SCRIPT, (route) => route.abort());
    await openWizard(page);
    await page.evaluate('window.print = () => (window.printed = true)');
    await page.getByRole('button', { name: /^☰/ }).click();
    await page.getByRole('button', { name: /^Print/ }).click();
    const printWindow = page.getByRole('dialog', { name: 'Print' });
    await printWindow.getByRole('button', { name: 'Print …' }).click();
    await expect(printWindow.getByRole('alert')).toContainText('Something went wrong on this page');
    expect(await page.evaluate('window.printed')).toBeUndefined();
    await page.unroute(SCRIPT);
    await printWindow.getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: STARTUP });
    await page.evaluate(beforePrint);
    await expect(page.locator('.print-sheet .part.features')).toHaveCount(1);
  });

  test("the message's Reload asks before it loses a change that couldn't be saved", async ({ page }) => {
    await page.setViewportSize(LAPTOP);
    await page.route(SCRIPT, (route) => route.abort());
    await openWizard(page);
    // The browser's storage is full from now on.
    await page.evaluate(`{
      const open = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (stores, mode, ...rest) {
        if (mode === 'readwrite') throw new DOMException('The storage is full', 'QuotaExceededError');
        return open.call(this, stores, mode, ...rest);
      };
      window.oldPage = true;
    }`);
    await page.getByRole('button', { name: 'Inspiration', exact: true }).click();
    await page.getByRole('button', { name: /^☰/ }).click();
    await page.getByRole('button', { name: /^Print/ }).click();
    const printWindow = page.getByRole('dialog', { name: 'Print' });
    await printWindow.getByRole('button', { name: 'Print …' }).click();
    const message = printWindow.getByRole('alert');
    await message.getByRole('button', { name: 'Reload' }).click();
    await expect(message).toContainText('Last change not saved');
    expect(await page.evaluate('window.oldPage')).toBe(true);
    await message.getByRole('button', { name: 'Reload anyway' }).click();
    await expect(page.locator('.top .status:not(.busy)')).toBeVisible({ timeout: STARTUP });
    expect(await page.evaluate('window.oldPage')).toBeUndefined();
  });
});

test('the paper size is left to the print dialog', async ({ page }) => {
  await page.goto('./');
  const sizes = (await page.evaluate(
    '[...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].filter((rule) => rule instanceof CSSPageRule).map((rule) => rule.style.size))',
  )) as string[];
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.every((size) => size === '')).toBe(true);
});
