// The sync service's admin page wears the app's Campfire theme, but the service has none of the app's files: the
// colours are copied into server/admin.ts. This keeps the copy in step with src/app.css, day and night.
import { describe, expect, it } from 'vitest';
import { blocksOf, themeTokens } from './theme-css.ts';
import { adminPage } from '../server/admin.ts';

/** What the page sets for itself: sizes, letters, and the ground of a text box and shadow the app has no token for. */
const OWN = ['--tap', '--font', '--display', '--field', '--shadow'];

/**
 * A token in use. Groups: its name.
 * Matches "var(--ink)" and "var(--ink, #000)"; doesn't match "--ink: #000".
 * Try it: https://regex101.com/?regex=var%5C%28%28--%5B%5Cw-%5D%2B%29&testString=color%3A%20var%28--ink%29%3B%20--ink%3A%20%23000
 */
const USED = /var\((--[\w-]+)/g;
/** Line breaks and indents, which differ between the two files: "a,\n    b" becomes "a, b". */
const SPACES = /\s+/g;

const page = adminPage('en');
const [day, night] = blocksOf(page).filter(({ selector }) => selector === ':root');
const names = (tokens: Record<string, string>): string[] => Object.keys(tokens).filter((name) => !OWN.includes(name));
const oneLine = (value: string | undefined): string | undefined => value?.replace(SPACES, ' ');

describe("the admin page's copy of the app's colours", () => {
  it('has every token the page uses', () => {
    const used = new Set([...page.matchAll(USED)].map(([, name]) => name!));
    expect([...used].filter((name) => !(name in day!.tokens))).toEqual([]);
  });

  it('gives every colour a value for the night too', () => {
    expect(names(night!.tokens).sort()).toEqual(names(day!.tokens).sort());
  });

  [
    { mode: 'light' as const, copy: day!.tokens },
    { mode: 'dark' as const, copy: night!.tokens },
  ].forEach(({ mode, copy }) => {
    const app = themeTokens('campfire', mode);

    it(`matches app.css (${mode})`, () => {
      const shared = names(copy).filter((name) => name !== '--bar');
      expect(Object.fromEntries(shared.map((name) => [name, oneLine(copy[name])]))).toEqual(
        Object.fromEntries(shared.map((name) => [name, oneLine(app[name])])),
      );
    });

    it(`has the app's sky in its top bar (${mode})`, () => {
      // By night the app paints stars over the sky, as layers before it; the page's bar goes without them.
      expect(copy['--bar']).toBeTruthy();
      expect(oneLine(app['--bar'])?.endsWith(oneLine(copy['--bar'])!), `${copy['--bar']} in app.css`).toBe(true);
    });
  });
});
