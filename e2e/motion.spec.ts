// Motion. The other specs run with reduced motion (playwright.config.ts);
// these switch it back on and check that each movement ends where the app without motion would be, and that a device
// set to reduce motion gets none of it. The SRD reference paladin, 92 hit points, +2 Halberd +8 / 1d10+4.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { openRestored, restore } from './restore.ts';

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

async function pressAtEdge(page: Page, button: Locator): Promise<void> {
  const box = await button.boundingBox();
  if (!box) throw new Error('no such button on screen');
  await page.mouse.move(box.x + EDGE_PX, box.y + box.height * HALF);
  await page.mouse.down();
  await page.waitForTimeout(PRESS_MS);
  await page.mouse.up();
}

/** The paladin as a backup file, restored on the start page. */
const PALADIN = {
  id: 'motion-paladin',
  name: 'Test Motion Paladin',
  classes: 'Paladin 8, Warlock 2',
  data: currentCharacter('paladin8-warlock2'),
};
const restorePaladin = (page: Page) => restore(page, [PALADIN]);
const openPaladin = (page: Page) => openRestored(page, PALADIN);

/** Every number the hit points card shows from now on, collected in the page. */
const WATCH_HP = `(() => {
  const now = document.querySelector('section.hp .now');
  window.hpSeen = [];
  new MutationObserver(() => window.hpSeen.push(Number(now.textContent))).observe(now, {
    subtree: true, childList: true, characterData: true,
  });
})()`;

/** What the play view shows while a character opens, each state once: the hit points, death saves, a glow, the tabs. */
const WATCH_OPENING = `(() => {
  window.openingSeen = [];
  const look = () => {
    const card = document.querySelector('section.hp');
    if (!card) return;
    const state = JSON.stringify({
      hp: card.querySelector('.now').textContent.trim(),
      deathSaves: card.querySelectorAll('.box').length,
      glows: card.querySelectorAll('.flash').length,
      tabs: [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()).join(' '),
    });
    if (window.openingSeen.at(-1) !== state) window.openingSeen.push(state);
  };
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
})()`;

/** The movements of the open window and of the dimmed page behind it, by their names in the CSS. */
const MOVEMENTS = `(() => {
  const dialog = document.querySelector('dialog[open]');
  return [getComputedStyle(dialog).animationName, getComputedStyle(dialog, '::backdrop').animationName];
})()`;
async function movements(page: Page): Promise<[window: string, behind: string]> {
  await expect(page.locator('dialog[open]')).toBeVisible();
  return page.evaluate(MOVEMENTS);
}

/** Taps the first choice's button in Build: where the page is two frames later, and where it ends. */
const SCROLL_TO_OPTIONS = `(async () => {
  [...document.querySelectorAll('.main .choice button')].find((button) => /Choose|Change/.test(button.textContent)).click();
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const soon = window.scrollY;
  await new Promise((done) => setTimeout(done, ${SETTLED}));
  return [soon, window.scrollY];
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

/**
 * Taps a tab of a `.line-tabs` row and tells what moves: whether the line slid, the heights it had in the row, how far it ends
 * from the open tab's edges, and how many parts of the page faded in. The movements are caught as they start, not looked
 * for frame by frame: a busy machine can skip every frame of a short one.
 */
const tapTab = (row: string, tab: string): string => `(async () => {
  const row = document.querySelector('${row}');
  const ink = row.querySelector(':scope > span[aria-hidden="true"]');
  const lit = () => row.querySelector('[aria-current], [aria-pressed="true"]');
  const top = () => ink?.offsetTop ?? 0;
  // A tab that just came may still have the line on its way. Tapped back at once, the line has not left yet: nothing slides.
  await Promise.allSettled((ink?.getAnimations() ?? []).map((slide) => slide.finished));
  const tops = new Set([top()]);
  let slid = false;
  ink?.addEventListener('transitionrun', (event) => (slid ||= event.propertyName === 'left'));
  let fades = 0;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, ...how) {
    if (frames[0].opacity === 0) fades += 1;
    return animate.call(this, frames, ...how);
  };
  [...row.querySelectorAll('a, button')].find((one) => one.textContent.trim().startsWith('${tab}')).click();
  const end = performance.now() + ${SETTLED};
  while (performance.now() < end) {
    await new Promise((done) => requestAnimationFrame(done));
    tops.add(top());
  }
  Element.prototype.animate = animate;
  const under = lit().getBoundingClientRect();
  const line = ink?.getBoundingClientRect();
  return {
    open: lit().textContent.trim(),
    ownLine: getComputedStyle(lit()).borderBottomColor,
    slid,
    off: line ? Math.max(...['left', 'right', 'bottom'].map((side) => Math.abs(line[side] - under[side]))) : null,
    fades,
    rows: tops.size,
  };
})()`;

interface Tapped {
  open: string;
  ownLine: string;
  slid: boolean;
  off: number | null;
  fades: number;
  /** The heights the line was at: one, or two when the tab stands on another line of the row. */
  rows: number;
}
const SEE_THROUGH = 'rgba(0, 0, 0, 0)';

/** The line slid to the tab and lies on its bottom edge, instead of the tab's own; the page faded in, once. */
async function expectSwitch(page: Page, row: string, tab: string): Promise<void> {
  const tapped = (await page.evaluate(tapTab(row, tab))) as Tapped;
  expect(tapped.open).toMatch(new RegExp(`^${tab}`));
  expect(tapped).toMatchObject({ ownLine: SEE_THROUGH, slid: true, fades: 1, rows: 1 });
  expect(tapped.off).toBeLessThan(1);
}

/** Px between the notes pages' line and the edges of the open tab. */
const OFF_TAB = `(() => {
  const row = document.querySelector('.line-tabs.pages');
  const [line, tab] = [row.querySelector(':scope > span[aria-hidden="true"]'), row.querySelector('[aria-pressed="true"]')];
  const [a, b] = [line.getBoundingClientRect(), tab.getBoundingClientRect()];
  return Math.max(Math.abs(a.left - b.left), Math.abs(a.right - b.right));
})()`;

const PLACES = '.top .line-tabs';
const PARTS = 'nav[aria-label="Parts"]';
const PHASES = '.line-tabs.phases';

/** An own monster with two phases, open in the editor. */
async function writeBoss(page: Page): Promise<void> {
  await page.goto('./#/dm/new');
  await page
    .getByLabel('Stat block', { exact: true })
    .fill('The Bellkeeper\nLarge Undead, CR 6\nAC 15, HP 136, Speed 9 m');
  await page.getByRole('button', { name: '+ Add a phase' }).click();
  await expect(page.getByLabel('Name of the phase')).toBeFocused();
}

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

    // The press animation shrinks the button: a press held 1.5 px inside its edge ends outside it, and the click
    // went to the card around it. src/press.ts hands it back to the button.
    await pressAtEdge(page, page.getByRole('button', { name: 'Heal', exact: true }));
    const pad = page.getByRole('dialog', { name: 'Heal' });
    await expect(pad).toBeVisible();
    // Inside a window too: only a window that opens during the press takes it away from the button.
    await page.waitForTimeout(SETTLED);
    await pressAtEdge(page, pad.getByRole('button', { name: '7', exact: true }));
    await expect(pad.locator('output')).toHaveText('7');
    await page.keyboard.press('Escape');
    await expect(pad).toBeHidden();

    // The dice: a few numbers, then the real total (the die plus the halberd's bonus).
    await page.getByRole('button', { name: '+2 Halberd attack roll +8', exact: true }).click();
    const card = page.getByRole('region', { name: 'Dice roll' });
    await expect(card.locator('.total .landed')).toBeAttached();
    // A plain roll has one die, kept, so its text is the number alone.
    const die = Number(await card.locator('.die').first().textContent());
    await expect(card.locator('.total')).toHaveText(String(die + HALBERD_BONUS));
  });
});

/** A companion entered by hand on the reference wizard's empty companion page. */
const GUARDIAN = 'P4.AScomp.';
const GUARDIAN_HP = 40;

test.describe('with motion, a companion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('counts and glows like the character, but not when another companion is shown', async ({ page }) => {
    const data = currentCharacter('wizard10-evoker');
    data.fields[`${GUARDIAN}Comp.Desc.Name`] = { value: 'Shield Guardian' };
    data.fields[`${GUARDIAN}Comp.Use.HP.Max`] = { value: String(GUARDIAN_HP) };
    await openRestored(page, { id: 'motion-companion', name: 'Test Wizard', classes: 'Wizard 10', data });
    const bar = page.getByRole('navigation', { name: 'Character and companions' });
    await bar.locator('button[aria-expanded]').click();
    await bar.getByRole('button', { name: 'Shield Guardian' }).click();
    const now = page.locator('section.hp .now');
    const glow = page.locator('section.hp .flash');
    await expect(now).toHaveText(String(GUARDIAN_HP));
    await expect(glow).toHaveCount(0);

    await page.evaluate(WATCH_HP);
    await takeDamage(page, DAMAGE);
    await expect(now).toHaveText(String(GUARDIAN_HP - DAMAGE));
    await expect(page.locator('section.hp .flash.hurt')).toBeAttached();
    const seen = (await page.evaluate('window.hpSeen')) as number[];
    expect(seen.some((n) => n < GUARDIAN_HP && n > GUARDIAN_HP - DAMAGE)).toBe(true);

    // The next companion comes on screen in its place: more hit points because it is another creature are no healing.
    await page.getByRole('button', { name: /Sheet menu/ }).click();
    await page.getByRole('button', { name: /^Companion Add/ }).click();
    const add = page.getByRole('dialog', { name: 'Add a companion' });
    await add.getByText('Otherworldly Steed', { exact: true }).click({ timeout: STARTUP });
    await add.getByRole('button', { name: 'Add Otherworldly Steed' }).click();
    const question = page.getByRole('dialog').filter({ hasText: 'Celestial' });
    await question.getByText('Fey', { exact: true }).click();
    await question.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByRole('heading', { name: 'Otherworldly Steed' })).toBeVisible({ timeout: STARTUP });
    await expect(now).toHaveText(/^[1-9]/);
    await expect(glow).toHaveCount(0);
  });
});

test.describe('with motion, opening things', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a character opens without 0 hit points or a late tab; windows keep their own movement', async ({ page }) => {
    await restorePaladin(page);
    await page.evaluate(WATCH_OPENING);
    await page.getByRole('link', { name: 'Test Motion Paladin' }).first().click();
    await expect(page.locator('section.hp .now')).toHaveText(String(FULL_HP), { timeout: STARTUP });
    await page.waitForTimeout(SETTLED);
    const states = ((await page.evaluate('window.openingSeen')) as string[]).map(
      (state) => JSON.parse(state) as { hp: string; deathSaves: number; glows: number; tabs: string },
    );
    // Empty until the sheet is there, then the real number: no 0, nothing in between, no death saves, no glow.
    expect(states.map((state) => state.hp)).toEqual(['–', String(FULL_HP)]);
    expect(states.every((state) => state.deathSaves === 0 && state.glows === 0)).toBe(true);
    expect(states[0]?.tabs).toContain('Spells');
    expect(states[0]?.tabs).toBe(states[1]?.tabs);

    // After a tab switch a window inside the tab moves like any other, not with the tab's own fade.
    await page.getByRole('tab', { name: 'Spells', exact: true }).click();
    await page.locator('#tab-panel button.spell[aria-haspopup="dialog"]').first().click();
    const [spell, behindSpell] = await movements(page);
    expect(spell).toMatch(/rise$/);
    expect(behindSpell).toMatch(/dim$/);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // A window that takes over from another one keeps the page behind it dimmed. The first of the two comes well after
    // the window before it, as by hand.
    await page.waitForTimeout(SETTLED);
    await page.getByRole('button', { name: 'Sheet menu' }).first().click();
    expect((await movements(page))[1]).toMatch(/dim$/);
    await page.getByRole('dialog').getByRole('button', { name: /^Look/ }).click();
    await expect(page.getByRole('dialog', { name: 'Look' })).toBeVisible();
    const [look, behindLook] = await movements(page);
    expect(look).toMatch(/rise$/);
    expect(behindLook).toBe('none');
  });
});

/** Clicks the button and collects where what lies below its text is, frame by frame, until it rests. */
const watchBelow = (button: string, row: string): string => `(async () => {
  const tapped = [...document.querySelectorAll('${row} button[aria-expanded]')].find((b) =>
    b.textContent.includes('${button}'),
  );
  // A feature's text comes after its row, an action's inside its group.
  let below = tapped.closest('${row}').nextElementSibling;
  if (below.matches('.room')) below = below.nextElementSibling;
  const seen = [below.getBoundingClientRect().top];
  tapped.click();
  const end = performance.now() + ${SETTLED};
  while (performance.now() < end) {
    await new Promise((done) => requestAnimationFrame(done));
    seen.push(below.getBoundingClientRect().top);
  }
  return seen;
})()`;

test.describe('with motion, texts that open', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the rows slide open and shut; the healing glow lies under the buttons', async ({ page }) => {
    await openPaladin(page);
    // A limited feature's name, and a tile of the actions: each text opens and closes in its own way in the page.
    for (const [name, row] of [
      ['Lay on Hands', '.uses'],
      ['Channel Divinity', '.group'],
    ] as const) {
      for (const opening of [true, false]) {
        const tops = (await page.evaluate(watchBelow(name, row))) as number[];
        const [from = 0, to = 0] = [tops[0], tops.at(-1)];
        expect(opening ? to - from : from - to).toBeGreaterThan(50);
        expect(tops.some((top) => top > Math.min(from, to) + 1 && top < Math.max(from, to) - 1)).toBe(true);
        // Only one way: it never overshoots or jumps back.
        expect(
          tops.every((top, i) => i === 0 || (opening ? top - (tops[i - 1] ?? top) : (tops[i - 1] ?? top) - top) > -1),
        ).toBe(true);
      }
    }
    await expect(page.locator('.room')).toHaveCount(0);

    await takeDamage(page, DAMAGE);
    const flash = page.locator('section.hp .flash.hurt');
    await expect(flash).toBeAttached();
    await expect(flash).toHaveCSS('z-index', '-1');
  });
});

test.describe('with motion, rows of tabs', () => {
  test.use({ reducedMotion: 'no-preference' });

  test("the game master's places, parts and phases: the line slides, the page fades in", async ({ page }) => {
    await page.goto('./#/dm/session');
    await expect(page.locator(`${PLACES}.inked`)).toBeAttached();
    for (const tab of ['Fight', 'Encounters', 'Monsters', 'Session']) await expectSwitch(page, PLACES, tab);

    await page.getByRole('button', { name: '+ Session', exact: true }).click();
    await page.getByRole('button', { name: '+ Add a part', exact: true }).click();
    await expect(page.getByLabel('Title of the part')).toBeFocused();
    await expectSwitch(page, PARTS, 'Notes');
    await expectSwitch(page, PARTS, 'New part');

    // The editor fades the form and the preview beside it.
    await writeBoss(page);
    const back = (await page.evaluate(tapTab(PHASES, 'Phase 1'))) as Tapped;
    expect(back).toMatchObject({ open: 'Phase 1', slid: true, fades: 2 });
    await page.getByRole('button', { name: 'Save monster' }).click();
    await expect(page.locator('.block-panel').getByRole('heading', { name: 'The Bellkeeper' })).toBeVisible();
    await expectSwitch(page, PHASES, 'Phase 2');

    // Another monster is not a switched tab: its own first phase comes without the movement. The mouse goes there first:
    // the button it leaves (whichever lies where "Save monster" was) fades its hover ground, which isn't meant here.
    const aboleth = page.locator('.list').getByRole('link', { name: /^Aboleth/ });
    await aboleth.hover();
    await expect.poll(() => page.evaluate('document.getAnimations().length')).toBe(0);
    await aboleth.click();
    await expect(page.locator('.block-panel').getByRole('heading', { name: 'Aboleth' })).toBeVisible();
    expect(await page.evaluate('document.getAnimations().length')).toBe(0);
  });

  test("a character's notes pages and gear lists: the line slides, the page fades in", async ({ page }) => {
    await openPaladin(page);
    await page.getByRole('tab', { name: 'Inventory', exact: true }).click();
    const gear = '.line-tabs[aria-label="Gear"]';
    await expect(page.locator(gear)).toBeVisible();
    await expectSwitch(page, gear, 'Extra equipment');
    await expectSwitch(page, gear, 'Adventuring gear');

    await page.getByRole('tab', { name: 'Notes', exact: true }).click();
    const pages = '.line-tabs.pages';
    // The new page opens once MPMB has made it.
    await page.getByRole('button', { name: '+ Add page' }).click();
    await expect(page.locator(`${pages} [aria-pressed="true"]`)).toHaveText('Notes page 2');
    await expectSwitch(page, pages, 'Notes page 1');
    await expectSwitch(page, pages, 'Notes page 2');
    // Another name changes the tab's width: the line goes along.
    await expectSwitch(page, pages, 'Notes page 1');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Page title').fill('What the party knows about the bell');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.locator(pages)).toContainText('about the bell');
    await page.waitForTimeout(SETTLED);
    expect(await page.evaluate(OFF_TAB)).toBeLessThan(1);
    // On a phone the tabs wrap: the line goes to the other row at once, never through the words between.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(SETTLED);
    const wrapped = (await page.evaluate(tapTab(pages, 'Notes page 2'))) as Tapped;
    expect(wrapped).toMatchObject({ open: 'Notes page 2', slid: false, fades: 1, rows: 2 });
    expect(wrapped.off).toBeLessThan(1);
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Build jumps to the options of a choice instead of gliding there', async ({ page }) => {
    // Upright on an iPad the options lie below the list of choices.
    await page.setViewportSize({ width: 768, height: 1024 });
    await openPaladin(page);
    await page.goto('./#/character/motion-paladin/build');
    await page.locator('.rail').getByText('Choices').first().click();
    await expect(
      page
        .locator('.main .choice')
        .getByRole('button', { name: /Choose|Change/ })
        .first(),
    ).toBeVisible();
    const [soon, end]: [number, number] = await page.evaluate(SCROLL_TO_OPTIONS);
    expect(end).toBeGreaterThan(0);
    expect(soon).toBe(end);
  });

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

  test("the game master's tabs keep their own line and the page is there at once", async ({ page }) => {
    await page.goto('./#/dm/session');
    await expect(page.locator(PLACES)).toBeVisible();
    const tapped = (await page.evaluate(tapTab(PLACES, 'Fight'))) as Tapped;
    expect(tapped).toMatchObject({ open: 'Fight', off: null, fades: 0 });
    expect(tapped.ownLine).not.toBe(SEE_THROUGH);
  });
});
