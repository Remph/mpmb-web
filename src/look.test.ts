import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ui } from './texts/both.ts';
import { blockTokens, color, contrast, mix, SHOWN, themeTokens } from '../test/theme-css.ts';
import {
  DEFAULT_LOOK,
  LOOK_KEY,
  lookAttributes,
  lookLine,
  lookToKeep,
  MODES,
  parseLook,
  SHEET_COLORS,
  sheetColor,
  shownMode,
  THEMES,
} from './look.ts';

/** WCAG AA for normal text. */
const READABLE = 4.5;
/** The same for large letters: from 24 px, or from about 19 px in bold. */
const READABLE_LARGE = 3;
/** The share of --ok in the tint behind a full spell count (SpellsStep's `.chip.full`). */
const OK_TINT = 0.18;
/** The share of --accent in the companion bar while the character is in a form (CompanionBar's `.bar.in-form`). */
const FORM_TINT = 0.12;

/** The share of --ink in the ground of the row looked at in a fight (FightScreen's `.row.shown`). */
const LOOKED_AT_TINT = 0.07;

// The colour stops of a linear gradient: "linear-gradient(100deg, #48309a, #7448ad 55%)" matches with the stops
// inside; the "radial-gradient(1px 1px at 8% 30%, #fff6d0 50%)" of a star doesn't.
// Try it: https://regex101.com/?regex=linear-gradient%5C%28%28%5B%5E%29%5D*%29%5C%29&testString=radial-gradient%281px%201px%20at%208%25%2030%25%2C%20%23fff6d0%2050%25%29%2C%20linear-gradient%28100deg%2C%20%2348309a%2C%20%237448ad%2055%25%29
const LINEAR_GRADIENT = /linear-gradient\(([^)]*)\)/g;

// A plain colour inside those stops: "#48309a" matches; "100deg" and "55%" don't.
// Try it: https://regex101.com/?regex=%23%5B0-9a-f%5D%7B6%7D&flags=gi&testString=100deg%2C%20%2348309a%2C%20%237448ad%2055%25
const HEX_COLOR = /#[0-9a-f]{6}/gi;

// A custom property in a Svelte style block: "--bar-p: #ffffff;" matches as --bar-p and #ffffff; "height: 1rem;" doesn't.
// Try it: https://regex101.com/?regex=%28--%5B%5Cw-%5D%2B%29%3A%5Cs*%28%5B%5E%3B%5D%2B%29%3B&testString=--bar-p%3A%20%23ffffff%3B%20height%3A%201rem%3B
const PREVIEW_TOKEN = /(--[\w-]+):\s*([^;]+);/g;

describe('parseLook', () => {
  it('gives the default look for nothing, junk or a bare value', () => {
    expect(parseLook(null)).toEqual(DEFAULT_LOOK);
    expect(parseLook('not json')).toEqual(DEFAULT_LOOK);
    expect(parseLook('"oled"')).toEqual(DEFAULT_LOOK);
  });

  it('keeps what it knows and defaults the rest', () => {
    expect(parseLook(JSON.stringify({ theme: 'campfire' }))).toEqual({ ...DEFAULT_LOOK, theme: 'campfire' });
    // A theme from a newer version of the app, a mode spelled wrong.
    expect(parseLook(JSON.stringify({ theme: 'sunset', mode: 'Dark', sheetColors: false }))).toEqual({
      ...DEFAULT_LOOK,
      sheetColors: false,
    });
  });
});

describe("the start page's tiles", () => {
  it('are big until someone picks small ones, and stay as picked', () => {
    expect(parseLook(null).smallTiles).toBe(false);
    const kept = JSON.stringify(lookToKeep(JSON.stringify({ mode: 'dark' }), { smallTiles: true }));
    expect(parseLook(kept)).toEqual({ ...DEFAULT_LOOK, mode: 'dark', smallTiles: true });
    expect(parseLook(JSON.stringify({ smallTiles: 'yes' })).smallTiles).toBe(false);
  });
});

describe('parseLook with a host default theme', () => {
  const campfireBuild = { ...DEFAULT_LOOK, theme: 'campfire' as const };

  it('shows the host default until a theme is picked', () => {
    expect(parseLook(null, campfireBuild).theme).toBe('campfire');
    expect(parseLook(JSON.stringify({ mode: 'dark' }), campfireBuild)).toEqual({ ...campfireBuild, mode: 'dark' });
  });

  it('keeps a picked theme, Purple too', () => {
    expect(parseLook(JSON.stringify({ theme: 'purple' }), campfireBuild).theme).toBe('purple');
  });

  it('is Purple in a build without one', () => {
    expect(DEFAULT_LOOK.theme).toBe('purple');
  });

  it('keeps no theme for someone who only changed light or dark, or sheet colours', () => {
    expect(lookToKeep(null, { mode: 'dark' })).toEqual({ mode: 'dark' });
    const darkOnly = JSON.stringify(lookToKeep(null, { mode: 'dark' }));
    expect(lookToKeep(darkOnly, { sheetColors: false })).toEqual({ mode: 'dark', sheetColors: false });
    expect(parseLook(darkOnly, campfireBuild)).toEqual({ ...campfireBuild, mode: 'dark' });
  });

  it('keeps a picked theme with later changes, and drops what it does not know', () => {
    const picked = JSON.stringify({ theme: 'oled', mode: 'Dark', extra: 1 });
    expect(lookToKeep(picked, { sheetColors: true })).toEqual({ theme: 'oled', sheetColors: true });
    expect(lookToKeep('not json', { theme: 'purple' })).toEqual({ theme: 'purple' });
  });
});

describe('shownMode', () => {
  it('follows the device only when asked to', () => {
    expect(shownMode({ ...DEFAULT_LOOK, mode: 'device' }, true)).toBe('dark');
    expect(shownMode({ ...DEFAULT_LOOK, mode: 'device' }, false)).toBe('light');
    expect(shownMode({ ...DEFAULT_LOOK, mode: 'light' }, true)).toBe('light');
    expect(shownMode({ ...DEFAULT_LOOK, mode: 'dark' }, false)).toBe('dark');
  });

  it('keeps OLED black dark whatever the mode says', () => {
    expect(shownMode({ ...DEFAULT_LOOK, theme: 'oled', mode: 'light' }, false)).toBe('dark');
  });
});

describe('lookLine', () => {
  it('names the theme and the mode in the current language, OLED always dark', () => {
    expect(lookLine({ ...DEFAULT_LOOK, theme: 'campfire', mode: 'light' }, ui.en)).toBe('Campfire, Light');
    expect(lookLine({ ...DEFAULT_LOOK, mode: 'device' }, ui.de)).toBe(`${ui.de.lookPurple}, ${ui.de.lookDevice}`);
    expect(lookLine({ ...DEFAULT_LOOK, theme: 'oled', mode: 'light' }, ui.en)).toBe(
      `${ui.en.lookOled}, ${ui.en.lookDark}`,
    );
  });
});

describe('sheetColor', () => {
  it("reads MPMB's colour names, not purple and not anything else", () => {
    expect(sheetColor('blue')).toBe('blue');
    expect(sheetColor(' Teal ')).toBe('teal');
    expect(sheetColor('purple')).toBeNull();
    expect(sheetColor('')).toBeNull();
    expect(sheetColor('magenta')).toBeNull();
    expect(sheetColor(undefined)).toBeNull();
  });
});

/**
 * public/look.js sets the look before the app runs; it must come to the same answer as src/look.ts for every
 * stored look, including ones it should ignore.
 */
describe('public/look.js', () => {
  const script = readFileSync(new URL('../public/look.js', import.meta.url), 'utf8');

  /** The attributes look.js sets; hostTheme is the data-default-theme the build wrote on <html>, if any. */
  function boot(stored: string | null, deviceDark: boolean, hostTheme: string | null = null): Record<string, string> {
    const attributes: Record<string, string> = {};
    runInNewContext(script, {
      localStorage: { getItem: (key: string) => (key === LOOK_KEY ? stored : null) },
      window: { matchMedia: () => ({ matches: deviceDark }) },
      document: {
        documentElement: {
          getAttribute: (name: string) => (name === 'data-default-theme' ? hostTheme : null),
          setAttribute: (name: string, value: string) => (attributes[name] = value),
        },
      },
    });
    return attributes;
  }

  const stored: (string | null)[] = [
    null,
    'not json',
    'null',
    JSON.stringify({ theme: 'sunset', mode: 'dusk' }),
    ...THEMES.flatMap((theme) => MODES.map((mode) => JSON.stringify({ theme, mode }))),
  ];
  stored.forEach((raw) =>
    [false, true].forEach((deviceDark) =>
      it(`agrees with src/look.ts for ${raw} (device ${deviceDark ? 'dark' : 'light'})`, () => {
        const { theme, mode } = lookAttributes(parseLook(raw), deviceDark);
        expect(boot(raw, deviceDark)).toEqual({ 'data-theme': theme, 'data-mode': mode });
      }),
    ),
  );

  // A host's default theme: someone who never picked one sees it, a picked theme stays.
  THEMES.forEach((hostTheme) =>
    stored.forEach((raw) =>
      it(`agrees with src/look.ts for ${raw} on a ${hostTheme} build`, () => {
        const { theme, mode } = lookAttributes(parseLook(raw, { ...DEFAULT_LOOK, theme: hostTheme }), true);
        expect(boot(raw, true, hostTheme)).toEqual({ 'data-theme': theme, 'data-mode': mode });
      }),
    ),
  );

  it('ignores a default theme it does not know', () => {
    expect(boot(null, false, 'sunset')).toEqual({ 'data-theme': 'purple', 'data-mode': 'light' });
  });

  it('shows the default look when storage is blocked', () => {
    const attributes: Record<string, string> = {};
    runInNewContext(script, {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
      },
      window: { matchMedia: () => ({ matches: false }) },
      document: {
        documentElement: {
          getAttribute: () => 'campfire',
          setAttribute: (name: string, value: string) => (attributes[name] = value),
        },
      },
    });
    expect(attributes).toEqual({ 'data-theme': 'campfire', 'data-mode': 'light' });
  });
});

describe('theme colours in app.css', () => {
  // Purple's light block is the full list; a theme that misses one would show Purple's colour there.
  const purple = blockTokens(':root') ?? {};
  const all = Object.keys(purple).filter((name) => purple[name]!.startsWith('#'));
  const ownBlocks = [
    ":root[data-mode='dark']",
    ":root[data-theme='campfire']",
    ":root[data-theme='campfire'][data-mode='dark']",
    ":root[data-theme='oled']",
  ];
  ownBlocks.forEach((selector) =>
    it(`${selector} sets every colour`, () => {
      const own = blockTokens(selector) ?? {};
      expect(all.filter((name) => !(name in own))).toEqual([]);
    }),
  );

  // The sky of Campfire's top bar goes on in the browser's bar above it, so the two meet in the same colour.
  (['light', 'dark'] as const).forEach((mode) =>
    it(`starts Campfire's sky with the browser bar's colour (${mode})`, () => {
      const tokens = themeTokens('campfire', mode);
      const [, stops = ''] = [...tokens['--bar']!.matchAll(LINEAR_GRADIENT)].at(-1) ?? [];
      expect(stops.match(HEX_COLOR)?.[0]).toBe(tokens['--browser-bar']);
    }),
  );

  SHOWN.forEach(({ theme, mode }) => {
    const tokens = themeTokens(theme, mode);
    const c = (name: string): string => color(tokens, name);
    it(`keeps text readable (${theme}, ${mode})`, () => {
      ['paper', 'surface'].forEach((background) => {
        expect(contrast(c('ink'), c(background))).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(c('ink-muted'), c(background))).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(c('accent'), c(background))).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(c('danger'), c(background))).toBeGreaterThanOrEqual(READABLE);
        // The roll card's natural 20: green letters on the card and on its dice.
        expect(contrast(c('ok'), c(background)), `--ok on --${background}`).toBeGreaterThanOrEqual(READABLE);
      });
      expect(contrast(c('on-accent'), c('accent'))).toBeGreaterThanOrEqual(READABLE);
      // Grey words with the pointer on them: a spell's spent free cast ("1× used").
      expect(contrast(c('ink-muted'), c('hover')), '--ink-muted on --hover').toBeGreaterThanOrEqual(READABLE);
      expect(contrast(c('accent'), c('accent-soft'))).toBeGreaterThanOrEqual(READABLE);
      expect(contrast(c('danger'), c('accent-soft')), '--danger on --accent-soft').toBeGreaterThanOrEqual(READABLE);
      // Build: "Done ✓" on a step's lilac note box, and a full spell count ("2 of 2") on its own green tint.
      expect(contrast(c('ok'), c('accent-soft')), '--ok on --accent-soft').toBeGreaterThanOrEqual(READABLE);
      ['paper', 'surface'].forEach((card) =>
        expect(
          contrast(c('ok'), mix(c('ok'), OK_TINT, c(card))),
          `--ok on its tint over --${card}`,
        ).toBeGreaterThanOrEqual(READABLE),
      );
      expect(contrast(c('hp'), c('hp-soft'))).toBeGreaterThanOrEqual(READABLE);
      expect(contrast(c('on-hp'), c('hp'))).toBeGreaterThanOrEqual(READABLE);
      expect(contrast(c('temp'), c('temp-soft'))).toBeGreaterThanOrEqual(READABLE);
      // A raised maximum on the hit point card: "/ 97" and "Max raised by 5" in --temp, "· normally 92" muted.
      expect(contrast(c('temp'), c('hp-soft')), '--temp on --hp-soft').toBeGreaterThanOrEqual(READABLE);
      expect(contrast(c('ink-muted'), c('hp-soft')), '--ink-muted on --hp-soft').toBeGreaterThanOrEqual(READABLE);
      // Buttons made of words there: "+ Condition" in a fight, "End" beside a raised maximum.
      expect(contrast(c('accent'), c('hp-soft')), '--accent on --hp-soft').toBeGreaterThanOrEqual(READABLE);
      ['pp', 'gp', 'ep', 'sp', 'cp'].forEach((coin) =>
        expect(contrast(c(coin), c(`${coin}-soft`))).toBeGreaterThanOrEqual(READABLE),
      );
    });

    // A painted top bar (Campfire's sky): its letters on every colour of the sky's gradient, the stars left out.
    // The small muted text sits at the bar's right end on a phone, so the last stop counts as much as the first.
    const sky = [...(tokens['--bar'] ?? '').matchAll(LINEAR_GRADIENT)].flatMap(
      ([, stops]) => stops!.match(HEX_COLOR) ?? [],
    );
    if (sky.length) {
      it(`keeps the top bar's letters readable on its sky (${theme}, ${mode})`, () => {
        sky.forEach((stop) => {
          ['on-bar', 'on-bar-muted', 'on-bar-link'].forEach((ink) =>
            expect(contrast(c(ink), stop), `--${ink} on ${stop}`).toBeGreaterThanOrEqual(READABLE),
          );
        });
      });
    }
    // With sheet colours: the name, the way back and the small text on the glow at its strongest.
    it(`keeps the top bar's letters readable on the glow of every sheet colour (${theme}, ${mode})`, () => {
      const strength = parseInt(tokens['--glow'] ?? '', 10) / 100;
      const letters = { name: tokens['--on-bar'] ?? c('ink'), small: c('on-glow-muted') };
      for (const sheet of SHEET_COLORS) {
        for (const ground of sky.length ? sky : [c('surface')]) {
          const glow = mix(c(`fill-${sheet}`), strength, ground);
          Object.entries(letters).forEach(([what, ink]) =>
            expect(contrast(ink, glow), `${what} on ${sheet}`).toBeGreaterThanOrEqual(READABLE),
          );
        }
      }
    });
    // The Sheet menu's window: its large bold words in the accent and the lines under them, on its glow's brightest part.
    it(`keeps the Sheet menu readable on the glow of every sheet colour (${theme}, ${mode})`, () => {
      const strength = parseInt(tokens['--window-glow'] ?? '', 10) / 100;
      for (const sheet of SHEET_COLORS) {
        const glow = mix(c(`sheet-${sheet}`), strength, c('surface'));
        expect(contrast(c(`sheet-${sheet}`), glow), `words on ${sheet}`).toBeGreaterThanOrEqual(READABLE_LARGE);
        const line = mix(c('ink'), 0.5, c('ink-muted'));
        expect(contrast(line, glow), `lines on ${sheet}`).toBeGreaterThanOrEqual(READABLE);
      }
    });
    // A magic item's rarity tag in the Lager: its word on its own ground.
    it(`keeps the rarity tags readable (${theme}, ${mode})`, () => {
      ['common', 'uncommon', 'rare', 'very-rare', 'legendary', 'artifact'].forEach((rarity) =>
        expect(contrast(c(`rarity-${rarity}`), c(`rarity-${rarity}-soft`)), rarity).toBeGreaterThanOrEqual(READABLE),
      );
      // A handed-out item's window glows in it: the grey lines stand on the glow, the word on its faded end.
      ['common', 'uncommon', 'rare', 'very-rare', 'legendary', 'artifact'].forEach((rarity) => {
        expect(contrast(c('ink-muted'), c(`rarity-${rarity}-soft`)), rarity).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(c(`rarity-${rarity}`), c('surface')), rarity).toBeGreaterThanOrEqual(READABLE);
      });
      // The plain glow of an item nobody knows the rarity of.
      expect(contrast(c('ink-muted'), c('accent-soft'))).toBeGreaterThanOrEqual(READABLE);
    });
    // The fight's order (FightScreen's `.row`): its small print on the row that has the turn and on the one looked at.
    it(`keeps the fight's marked rows readable (${theme}, ${mode})`, () => {
      const lookedAt = mix(c('ink'), LOOKED_AT_TINT, c('surface'));
      expect(contrast(c('accent'), c('accent-soft')), 'the name of whose turn it is').toBeGreaterThanOrEqual(READABLE);
      ['ink', 'ink-muted', 'stat-init', 'stat-dc', 'hp'].forEach((letters) => {
        expect(contrast(c(letters), c('accent-soft')), `${letters} on the turn`).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(c(letters), lookedAt), `${letters} on the one looked at`).toBeGreaterThanOrEqual(READABLE);
      });
    });
    // A sheet colour takes the accent's place: as text on the cards and its wash, and under the button text.
    SHEET_COLORS.forEach((sheet) =>
      it(`keeps ${sheet} readable as the accent (${theme}, ${mode})`, () => {
        const accent = c(`sheet-${sheet}`);
        expect(contrast(accent, c('surface'))).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(accent, c('paper'))).toBeGreaterThanOrEqual(READABLE);
        expect(contrast(accent, c(`sheet-${sheet}-soft`))).toBeGreaterThanOrEqual(READABLE);
        // The grey second line of a chosen row, which stands on the wash (app.css, `.option-row` and `aria-pressed`).
        expect(contrast(c('ink-muted'), c(`sheet-${sheet}-soft`)), 'grey on a chosen row').toBeGreaterThanOrEqual(
          READABLE,
        );
        expect(contrast(accent, c('hp-soft')), 'words on the hit point card').toBeGreaterThanOrEqual(READABLE);
        // The companion bar's own words are --ink: a form's stronger tint is too strong for the accent.
        const formBar = mix(accent, FORM_TINT, c(`sheet-${sheet}-soft`));
        expect(contrast(c('ink'), formBar), 'words on the bar of a form').toBeGreaterThanOrEqual(READABLE);
        expect(contrast(c('on-accent'), accent)).toBeGreaterThanOrEqual(READABLE);
        // The grey lines of a handed-out item's window when nobody knows the rarity: they start below the title, where
        // the glow is weaker than at its corner.
        const glow = mix(c(`sheet-${sheet}-soft`), 0.8, c('surface'));
        expect(contrast(c('ink-muted'), glow), 'grey on the plain glow').toBeGreaterThanOrEqual(READABLE);
      }),
    );
  });
});

/**
 * The Look window draws a small picture of each theme with fixed colours (it must show the other themes, not
 * the one on screen), copied from app.css; this keeps the copies in step when a theme's colours change.
 */
describe("the Look window's theme previews", () => {
  const svelte = readFileSync(new URL('./views/LookWindow.svelte', import.meta.url), 'utf8');
  /** The custom properties of one preview half, e.g. ".campfire .dark { --p: ...; }". */
  function preview(theme: string, mode: string): Record<string, string> {
    const body = svelte.split(`.${theme} .${mode} {`)[1]?.split('}')[0] ?? '';
    return Object.fromEntries([...body.matchAll(PREVIEW_TOKEN)].map(([, name, value]) => [name!, value!.trim()]));
  }

  SHOWN.forEach(({ theme, mode }) => {
    it(`matches app.css (${theme}, ${mode})`, () => {
      const tokens = themeTokens(theme, mode);
      const half = preview(theme, mode);
      expect(half['--p'], 'page').toBe(tokens['--paper']);
      expect(half['--a'], 'accent').toBe(tokens['--accent']);
      // The bar: the theme's sky (its colours, in order, may leave out a middle stop) or else the card colour.
      const sky = [...(tokens['--bar'] ?? '').matchAll(LINEAR_GRADIENT)].flatMap(
        ([, stops]) => stops!.match(HEX_COLOR) ?? [],
      );
      const drawn = half['--bar-p']?.match(HEX_COLOR) ?? [];
      if (sky.length) {
        expect(drawn[0], 'sky start').toBe(sky[0]);
        expect(drawn.at(-1), 'sky end').toBe(sky.at(-1));
      } else expect(half['--bar-p'], 'bar').toBe(tokens['--surface']);
    });
  });
});
