// The start page's line-up in a real browser: the character played last bigger, the portraits at their full size, the
// "•••" window, and the spot in a portrait that the player picks on the Profile tab.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { restore } from './restore.ts';

/** Loading MPMB's scripts on a sheet takes a while in a fresh browser. */
const STARTUP = 120_000;
const DAY = '2026-11-15T00:00:00.000Z';
const EARLIER = '2026-11-14T00:00:00.000Z';
const FIRST = '2026-11-13T00:00:00.000Z';

/** Two pictures made in the page, a small one and its full size: a photo, or a figure with nothing around it. */
const picture = (page: Page, figure: boolean): Promise<{ src: string; thumb: string }> =>
  page.evaluate(`(() => {
    const draw = (width) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = width * 2;
      const context = canvas.getContext('2d');
      context.fillStyle = '#86a';
      if (${figure}) context.fillRect(width / 3, width / 4, width / 3, width);
      else context.fillRect(0, 0, width, width * 2);
      return canvas.toDataURL(${figure} ? 'image/png' : 'image/jpeg');
    };
    return { src: draw(320), thumb: draw(80) };
  })()`);

/**
 * Characters from a backup: the paladin with a photo (changed last), Odalys with a figure, `last` and any `others`
 * (with as much text as a tile can hold: three classes, a new sheet version) without a picture.
 */
async function lineUp(page: Page, last = 'Wren', ...others: string[]): Promise<void> {
  await page.goto('./');
  const data = currentCharacter('paladin8-warlock2');
  const character = (
    id: string,
    name: string,
    updated: string,
    more: { full?: boolean; color?: string; portrait?: { src: string; thumb: string } },
  ) => ({
    id,
    name,
    classes: more.full ? 'Barbarian 5, Artificer 3, Sorcerer 2' : 'Paladin (Oath of Devotion) 8, Warlock 2',
    species: 'Dragonborn (Chromatic, Lightning)',
    created: updated,
    updated,
    ...(more.full ? { sheetUpdate: { from: '24.2.0', to: '24.2.1', date: '', seen: false, changes: 1 } } : {}),
    ...(more.color ? { color: more.color } : {}),
    ...(more.portrait ? { portrait: more.portrait.thumb } : {}),
    data: { ...data, ...(more.portrait ? { images: { portrait: more.portrait } } : {}) },
  });
  await restore(page, [
    character('brannoc', 'Brannoc', DAY, { color: 'red', portrait: await picture(page, false) }),
    character('odalys', 'Odalys', EARLIER, { color: 'green', portrait: await picture(page, true) }),
    character('wren', last, FIRST, {}),
    ...others.map((name, i) => character(`other-${i}`, name, FIRST, { full: true })),
  ]);
  await expect(page.locator('.slab')).toHaveCount(3 + others.length);
}

const slab = (page: Page, name: string) => page.locator('.slab', { hasText: name });
const widthOf = async (page: Page, name: string): Promise<number> => (await slab(page, name).boundingBox())?.width ?? 0;
const pixels = (page: Page, name: string): Promise<number> =>
  slab(page, name)
    .locator('img')
    .evaluate((image: { naturalWidth: number }) => image.naturalWidth);
/** How far the page scrolls sideways, in px. */
const sideways = (page: Page): Promise<number> =>
  page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');

test('a reload never says "No characters yet" first, and a long name on a phone is not cut off', async ({ page }) => {
  await lineUp(page, 'Maximiliane-Friederike von und zu Hohenstein');
  // Every heading one can see, from the first frame on.
  await page.addInitScript(`(() => {
    window.seen = new Set();
    const look = () => {
      const heading = document.querySelector('h1');
      if (heading && getComputedStyle(heading).visibility === 'visible') window.seen.add(heading.textContent);
      requestAnimationFrame(look);
    };
    look();
  })()`);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  await expect(page.locator('.slab')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Who are you playing?' })).toBeVisible();
  await expect.poll(() => page.evaluate('[...window.seen]')).toEqual(['Who are you playing?']);

  // The slab's upper edge falls by 18 px towards the left, where the text starts.
  const long = slab(page, 'Maximiliane');
  const top = async (part: Locator) => (await part.boundingBox())?.y ?? 0;
  expect((await top(long.locator('.name'))) - (await top(long))).toBeGreaterThanOrEqual(18);
});

test('the character played last is the biggest, until the Look window says otherwise', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await lineUp(page);
  await expect(page.locator('.characters').getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('not affiliated with or endorsed by').first()).toBeVisible();
  // Twice as wide, give or take the slant they share.
  await expect.poll(async () => (await widthOf(page, 'Brannoc')) / (await widthOf(page, 'Wren'))).toBeGreaterThan(1.7);

  await page.getByRole('button', { name: 'Look' }).click();
  const look = page.getByRole('dialog', { name: 'Look' });
  await look.getByRole('switch', { name: /^Last played bigger/ }).click();
  await look.getByRole('button', { name: 'Done' }).click();
  const apart = async () => Math.abs((await widthOf(page, 'Brannoc')) - (await widthOf(page, 'Wren')));
  await expect.poll(apart).toBeLessThan(2);
  await page.reload();
  await expect.poll(apart).toBeLessThan(2);

  for (const width of [320, 390, 699, 700, 820, 1024, 1180, 2560]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => sideways(page), `${width} px wide`).toBe(0);
  }
  expect(errors).toEqual([]);
});

test('a slab shows the full picture, and a figure without a background stands over its edge', async ({ page }) => {
  await lineUp(page);
  // The small copy first, then the full one from the stored character.
  await expect.poll(() => pixels(page, 'Brannoc')).toBe(320);
  await expect.poll(() => pixels(page, 'Odalys')).toBe(320);
  await expect(slab(page, 'Odalys')).toHaveClass(/\bcut\b/);
  await expect(slab(page, 'Brannoc')).not.toHaveClass(/\bcut\b/);
  await expect(slab(page, 'Wren').locator('img')).toHaveCount(0);
  const edge = (await slab(page, 'Odalys').boundingBox())?.y ?? 0;
  expect((await slab(page, 'Odalys').locator('img').boundingBox())?.y).toBeLessThan(edge);
});

test('"•••" backs up or deletes, and does not open the character', async ({ page }) => {
  await lineUp(page);
  await page.getByRole('button', { name: 'More for Wren' }).click();
  const window = page.getByRole('dialog', { name: 'Wren' });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    window.getByRole('button', { name: 'Back up' }).click(),
  ]);
  expect(file.suggestedFilename()).toContain('wren');

  await page.getByRole('button', { name: 'More for Wren' }).click();
  await window.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete character?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.slab')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Who are you playing?' })).toBeVisible();
});

test('the face picked in the portrait stays in view on the start page', async ({ page }) => {
  await lineUp(page);
  const top = () =>
    slab(page, 'Brannoc')
      .locator('img')
      .evaluate((image: { offsetTop: number }) => image.offsetTop);
  await expect.poll(() => pixels(page, 'Brannoc')).toBe(320);
  const before = await top();

  await slab(page, 'Brannoc').getByRole('link').click();
  await page.getByRole('tab', { name: 'Profile' }).click({ timeout: STARTUP });
  await page.getByRole('button', { name: 'Start page view' }).click();
  const window = page.getByRole('dialog', { name: 'Picture on the start page' });
  const portrait = window.getByRole('button', { name: 'Tap the face in the portrait' });
  const box = await portrait.boundingBox();
  // Near the picture's lower edge, far from the usual spot.
  await portrait.click({ position: { x: (box?.width ?? 0) / 2, y: (box?.height ?? 0) * 0.8 } });
  await expect(window.getByRole('slider', { name: 'Top to bottom' })).toHaveValue(/^0\.(79|8|81)$/);
  await window.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: '← Characters' }).click();
  await expect.poll(top).toBeLessThan(before);
});

test('small tiles stand side by side with fewer details, and stay small after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await lineUp(page, 'Maximiliane-Friederike von und zu Hohenstein');
  await expect(slab(page, 'Brannoc')).toContainText('Dragonborn');

  await page.getByRole('button', { name: 'Look' }).click();
  const look = page.getByRole('dialog', { name: 'Look' });
  const sizes = look.getByRole('group', { name: /^Tiles on the start page/ });
  await expect(sizes.getByRole('button', { name: 'Big' })).toHaveAttribute('aria-pressed', 'true');
  await sizes.getByRole('button', { name: 'Small' }).click();
  await expect(sizes.getByRole('button', { name: 'Small' })).toHaveAttribute('aria-pressed', 'true');
  await look.getByRole('button', { name: 'Done' }).click();
  await page.reload();

  const brannoc = slab(page, 'Brannoc');
  await expect(brannoc).toContainText('Paladin 8, Warlock 2');
  await expect(brannoc).not.toContainText('Dragonborn');
  await expect(brannoc).not.toContainText('Changed');
  await expect.poll(() => pixels(page, 'Brannoc')).toBe(320);
  // The one played last is still the widest.
  await expect
    .poll(async () => (await widthOf(page, 'Brannoc')) / (await widthOf(page, 'Odalys')))
    .toBeGreaterThan(1.7);

  for (const width of [320, 390, 500, 699, 700, 820, 1024, 1180, 2560]) {
    await page.setViewportSize({ width, height: 800 });
    // The page measures itself and shares out its rows a frame later; before that, the checks would see the old rows.
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    await expect.poll(() => sideways(page), `${width} px wide`).toBe(0);
    // No name grows out of its tile's upper edge. Read in one go: the tiles move while the page takes its new width.
    const grownOut = () =>
      page.locator('.slab').evaluateAll((tiles) =>
        tiles
          .map((tile) => tile.querySelector('.name'))
          .filter((name) => name && name.getBoundingClientRect().y < name.closest('.slab')!.getBoundingClientRect().y)
          .map((name) => name!.textContent),
      );
    await expect.poll(grownOut, `${width} px wide`).toEqual([]);
  }
  // On a phone two stand side by side, below the wide one.
  await page.setViewportSize({ width: 390, height: 800 });
  const top = async (name: string) => (await slab(page, name).boundingBox())?.y ?? 0;
  // Below first: on the wide page before, all of them stood in one row, side by side too.
  await expect.poll(async () => (await top('Odalys')) - (await top('Brannoc'))).toBeGreaterThan(0);
  await expect.poll(async () => (await top('Odalys')) - (await top('Maximiliane'))).toBe(0);

  await page.getByRole('button', { name: 'More for Odalys' }).click();
  await expect(page.getByRole('dialog', { name: 'Odalys' }).getByRole('button', { name: 'Back up' })).toBeVisible();
  await page.keyboard.press('Escape');
  await slab(page, 'Odalys').getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Odalys', level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test('no letter of a small tile lies beyond its slanted edge, and a long word stays in one piece', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mpmb-web.look', JSON.stringify({ smallTiles: true })));
  await lineUp(page, 'Thunderhammer Wobblebottom', 'Maximiliane-Friederike von und zu Hohenstein');
  // Every line of text whose upper end the tile's left edge cuts, and every word on two lines.
  const damaged = () =>
    page.evaluate(`[...document.querySelectorAll('.slab')].flatMap((tile) => {
      const box = tile.getBoundingClientRect();
      const slant = parseFloat(getComputedStyle(tile).getPropertyValue('--slant'));
      const range = document.createRange();
      const cut = [...tile.querySelectorAll('.text > *')].filter((part) => {
        range.selectNodeContents(part);
        return [...range.getClientRects()].some(
          (line) => line.left < box.left + slant * (1 - (line.top - box.top) / box.height) - 1.5,
        );
      });
      const name = tile.querySelector('.name').firstChild;
      const broken = [...name.data.matchAll(/[^ -]+/g)].filter((word) => {
        range.setStart(name, word.index);
        range.setEnd(name, word.index + word[0].length);
        return new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size > 1;
      });
      return [...cut.map((part) => 'cut: ' + part.textContent.trim()), ...broken.map((word) => 'broken: ' + word[0])];
    })`);
  for (const width of [320, 390, 640, 820, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    // The page measures itself and shares out its rows a frame later.
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    await expect.poll(damaged, `${width} px wide`).toEqual([]);
  }
});
