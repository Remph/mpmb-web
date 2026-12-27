// Nothing may be wider than a phone. One box that sticks out past the right edge makes the page scroll
// sideways, and Chrome on Android then zooms the whole page out to fit it and keeps that zoom after the
// box is gone: the top bar ends short of the right edge and its top is cut off until a reload. Nor may a text box have
// text under 16 px (see SMALL_FIELDS). The check walks a new character's Build steps, play tabs and a few windows at
// 360 px.
import { expect, test, type Page } from '@playwright/test';
import { closeWhatChanged, untilWhatChanged } from './what-changed.ts';

const STARTUP = 120_000;
/** A small Android phone (many are 360 px wide); wider phones have more room, not less. */
const PHONE = { width: 360, height: 800 };
/** The same phone on its side counts as a laptop: tabs at the top, no bar. */
const TURNED = { width: 800, height: 360 };
/** The place of the ability scores among the ten steps. */
const ABILITY_SCORES = 4;

/**
 * The outermost elements whose right edge passes the screen's, leaving out those inside something that
 * scrolls or clips sideways (the tab strip, a table that scrolls on its own): those don't widen the page.
 * Not the app's own element: it clips everything (app.css), so that a too-wide box can't break the page,
 * but the box is still a bug.
 * A string, not a function: this file is type-checked with Node's types, which have no `document`.
 */
const STICKING_OUT = `(() => {
  const width = document.documentElement.clientWidth;
  const contained = (element) => {
    for (let up = element.parentElement; up && up.id !== 'app' && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflowX !== 'visible') return true;
    }
    return false;
  };
  const out = [...document.body.querySelectorAll('*')].filter((element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.right > width + 1 && !contained(element);
  });
  return out
    .filter((element) => !out.includes(element.parentElement))
    .map((element) => element.tagName.toLowerCase() + '.' + [...element.classList].filter((c) => !c.startsWith('svelte-')).join('.'));
})()`;

/**
 * Text boxes and selects whose text is under 16 px. Firefox on Android (and Safari) zooms the page into such a
 * box when it gets the focus and stays zoomed after: a window opened from there had its top and left edge off
 * the screen. Tick boxes, radio buttons and file pickers don't zoom.
 */
const SMALL_FIELDS = `[...document.querySelectorAll('input, textarea, select')]
  .filter((field) => !field.matches('[type=checkbox], [type=radio], [type=file], [type=hidden], [type=range], [type=color]'))
  .filter((field) => field.getClientRects().length > 0 && parseFloat(getComputedStyle(field).fontSize) < 16)
  .map((field) => field.tagName.toLowerCase() + '.' + [...field.classList].filter((c) => !c.startsWith('svelte-')).join('.')
    + ' ' + getComputedStyle(field).fontSize + ' ' + (field.labels?.[0]?.innerText ?? field.getAttribute('aria-label') ?? ''))`;

/**
 * Buttons in an open window whose label runs past their edge. On a phone up to three buttons share a window's
 * bottom row; a long German word ("herunterladen") once ran out of its third of 360 px.
 */
const SPILLING_BUTTONS = `[...document.querySelectorAll('dialog[open] button')]
  .filter((button) => button.getClientRects().length > 0 && button.innerText.trim())
  .filter((button) => {
    const box = button.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(button);
    const text = range.getBoundingClientRect();
    return text.left < box.left - 0.5 || text.right > box.right + 0.5;
  })
  .map((button) => button.innerText.trim())`;

/** One after another: each check clicks on the page the next one reads. */
const oneByOne = <T>(items: T[], run: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>((done, item) => done.then(() => run(item)), Promise.resolve());

async function checkPhoneView(page: Page, where: string) {
  // Opened <details> show what a player would open at the table.
  await page.evaluate("document.querySelectorAll('details').forEach((details) => (details.open = true))");
  expect.soft(await page.evaluate(STICKING_OUT), where).toEqual([]);
  expect.soft(await page.evaluate(SMALL_FIELDS), `${where}: text under 16 px`).toEqual([]);
  expect.soft(await page.evaluate(SPILLING_BUTTONS), `${where}: button labels past their edge`).toEqual([]);
}

test('on a phone, no Build step and no play tab is wider than the screen or zooms into a field', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await closeWhatChanged(page);

  await page.goto('./');
  await checkPhoneView(page, 'start page');
  await page.getByRole('button', { name: 'New character' }).click();
  // MPMB's own closing buttons share the bottom row on a phone, like the app's: a first-run Source
  // selection has Apply alone, so it takes the whole row.
  const sources = page.getByRole('dialog', { name: 'Source selection' });
  const apply = sources.getByRole('button', { name: 'Apply' });
  await apply.waitFor({ timeout: STARTUP });
  expect((await apply.boundingBox())?.width ?? 0).toBeGreaterThan(PHONE.width - 48);
  await checkPhoneView(page, 'Source selection');
  await apply.click();
  // On a phone the ten steps fold into one picker above the step; its middle opens them as a sheet.
  const picker = page.getByRole('navigation', { name: 'Steps' });
  await expect(picker).toBeVisible({ timeout: STARTUP });
  const goTo = async (name: RegExp) => {
    await picker.getByRole('button', { name: /of 10/ }).click();
    await page.getByRole('dialog', { name: 'Steps' }).getByRole('button', { name }).click();
    await expect(page.getByRole('dialog', { name: 'Steps' })).toHaveCount(0);
  };
  // A class, so that the steps after it have something to show.
  await page.getByRole('button', { name: 'Choose a class' }).click();
  // The class list's button whose name starts with "Wizard": "Wizard (SRD 5.2.1)" yes, "Bard" no.
  // Try it: https://regex101.com/?regex=%5EWizard&testString=Wizard%20(SRD%205.2.1)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Wizard/ })
    .click();
  // MPMB says what the class changed once the engine has worked it out, and only then the top bar names the class. A tap
  // that pop-up opens in the middle of doesn't count.
  await expect(page.getByRole('banner')).toContainText('Wizard 1');
  await picker.getByRole('button', { name: /of 10/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Steps' });
  await expect(sheet.getByRole('button', { name: /^Class & level/ })).toContainText('Wizard 1');
  await checkPhoneView(page, 'Steps sheet');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  // Step by step with the picker's arrow; the picker names the step and stays on top while the step scrolls.
  const next = picker.getByRole('button', { name: /^Next step/ });
  let tall = 0;
  for (let n = 1; n <= 10; n++) {
    await expect(picker).toContainText(`${n} of 10`);
    await checkPhoneView(page, `Build step ${n}`);
    // A step taller than the screen scrolls past the top bar; the picker then sits at the top.
    if (await page.evaluate('document.documentElement.scrollHeight > innerHeight + 100')) {
      await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
      await expect.poll(async () => (await picker.boundingBox())?.y).toBe(0);
      tall++;
    }
    for (const button of await picker.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(
        [box?.width ?? 0, box?.height ?? 0].every((side) => side >= 44),
        `picker button, step ${n}`,
      ).toBe(true);
    }
    // On a new character the ability scores' step itself changes something for MPMB.
    if (n + 1 === ABILITY_SCORES) await untilWhatChanged(page, () => next.click());
    else if (n < 10) await next.click();
  }
  expect(tall, 'steps taller than the screen').toBeGreaterThan(2);
  await expect(next).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Done: to the play view' })).toBeVisible();

  // MPMB's own dialogs have their own, smaller text (15 px): its Ability Scores dialog is full of text boxes.
  await goTo(/Ability scores/);
  await page.getByRole('button', { name: 'Open MPMB’s ability scores dialog' }).click();
  const scores = page.getByRole('dialog').last();
  await expect(scores.getByRole('textbox').first()).toBeVisible();
  expect.soft(await page.evaluate(SMALL_FIELDS), 'MPMB’s Ability Scores dialog: text under 16 px').toEqual([]);
  await scores.getByRole('button', { name: 'Cancel' }).click();
  await expect(scores.getByRole('textbox')).toHaveCount(0);

  // A weapon, for the attack's proficiency and ability window below (a text box in a window: where the zoom hurt).
  await goTo(/Armour & weapons/);
  await page
    .getByRole('button', { name: /Add a weapon/ })
    .first()
    .click();
  await checkPhoneView(page, 'weapon list');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Dagger/ })
    .click();
  // MPMB's numbers in the row first: when the engine answers, they make the row taller and move the link below
  // (a tap aimed before that focused the link without following it, so the play view never came).
  await expect(page.locator('li.weapon').filter({ hasText: 'Dagger' }).locator('.hit')).toHaveText(/^[+-]\d+$/);

  // A link that acts as a button looks like one: bold words without the browser's underline.
  const toPlay = page.getByRole('link', { name: 'To the play view' });
  await expect(toPlay).toHaveCSS('text-decoration-line', 'none');
  await toPlay.click();
  // The phone layout: the places sit in a bar at the bottom; More opens the rarer ones and the rests.
  const places = page.getByRole('navigation', { name: 'Parts of the sheet' });
  const more = places.getByRole('button', { name: 'More' });
  await oneByOne(await places.getByRole('button').all(), async (place) => {
    const name = await place.innerText();
    if (name === 'More') return;
    await place.click();
    await expect(place).toHaveAttribute('aria-current', 'page');
    await checkPhoneView(page, `play tab ${name}`);
  });
  // A new character has no gear, so the Inventory above had no item name box to measure: add one.
  await places.getByRole('button', { name: 'Inventory' }).click();
  const addItem = page.getByRole('textbox', { name: 'Add an item …' });
  await addItem.fill('Rope');
  await addItem.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Item name' })).toHaveCount(1);
  await checkPhoneView(page, 'play tab Inventory with an item');
  // An open More stays when the phone is turned, though its bar goes.
  await more.click();
  await page.setViewportSize(TURNED);
  await expect(places).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
  await page.setViewportSize(PHONE);
  await expect(places).toBeVisible();
  // Closed without a pick, More gives the focus back to its button.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'More' })).toHaveCount(0);
  await expect(more).toBeFocused();
  await oneByOne(['Features', 'Profile', 'Notes'], async (name) => {
    await more.click();
    const window = page.getByRole('dialog', { name: 'More' });
    await checkPhoneView(page, 'More window');
    // Windows come up from the bottom on a phone, full width; More sits on the tab bar, lit.
    const box = await window.boundingBox();
    const barTop = (await places.boundingBox())?.y ?? 0;
    expect(box && [Math.round(box.x), Math.round(box.width), Math.round(box.y + box.height)]).toEqual([
      0,
      PHONE.width,
      Math.round(barTop),
    ]);
    await expect(more).toHaveClass(/\blit\b/);
    await window.getByRole('button', { name }).click();
    await expect(window).toHaveCount(0);
    await expect(more).toHaveAttribute('aria-current', 'page');
    await checkPhoneView(page, `play tab ${name}`);
  });

  // Any window closed with Escape gives the focus back to the button that opened it (Modal does it).
  const damage = page.locator('.strip').getByRole('button', { name: 'Damage' });
  await damage.click();
  await expect(page.getByRole('dialog', { name: 'Take damage' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Take damage' })).toHaveCount(0);
  await expect(damage).toBeFocused();
  // A window that replaces the Sheet menu (Look) goes back to the menu's own button.
  const menuButton = page.getByRole('button', { name: 'Sheet menu', exact: true });
  await menuButton.click();
  await page.getByRole('dialog', { name: 'Sheet menu' }).getByRole('button', { name: /^Look/ }).click();
  await expect(page.getByRole('dialog', { name: 'Look' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menuButton).toBeFocused();

  // The hit points stay on screen while a tab scrolls, and every place in the bar is a 44 px target.
  await places.getByRole('button', { name: 'Combat' }).click();
  await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
  const strip = page.getByRole('region', { name: 'Hit points' });
  await expect.poll(async () => (await strip.boundingBox())?.y).toBe(0);
  for (const place of await places.getByRole('button').all()) {
    expect((await place.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await page.evaluate('window.scrollTo(0, 0)');

  // The Heal window's Heal / Temp HP switch keeps the number typed so far (one window for both kinds).
  await strip.getByRole('button', { name: 'Heal', exact: true }).click();
  await page.getByRole('dialog', { name: 'Heal' }).getByRole('button', { name: '7', exact: true }).click();
  await page.getByRole('dialog', { name: 'Heal' }).getByRole('button', { name: 'Temp HP' }).click();
  const tempPad = page.getByRole('dialog', { name: 'Temporary hit points' });
  await expect(tempPad.locator('output')).toHaveText('7');
  await tempPad.getByRole('button', { name: 'Apply' }).click();
  await expect(strip).toContainText('+7 temp');

  await page.getByRole('button', { name: /^Proficiency and ability of Dagger/ }).click();
  await checkPhoneView(page, 'attack setup window');
  await page.keyboard.press('Escape');

  // German has the longest step and class names: each step at 360 px, the picker's name and the class rows whole.
  await page.evaluate("localStorage.setItem('mpmb-web.lang', 'de'); location.hash += '/build'");
  await page.reload();
  const schritte = page.getByRole('navigation', { name: 'Schritte' });
  await expect(schritte).toBeVisible({ timeout: STARTUP });
  const cut = `[...document.querySelectorAll('nav .lines b, .pick span:first-child')]
    .filter((text) => text.scrollWidth > text.clientWidth + 1).map((text) => text.textContent)`;
  for (let n = 1; n <= 10; n++) {
    await expect(schritte).toContainText(`${n} von 10`);
    await checkPhoneView(page, `German Build step ${n}`);
    expect.soft(await page.evaluate(cut), `German Build step ${n}: names cut short`).toEqual([]);
    if (n < 10) await schritte.getByRole('button', { name: /^Nächster Schritt/ }).click();
  }
});
