import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chosenDefaultTheme, THEMES, themeSetting } from '../src/themes.ts';
import { withDefaultTheme } from '../tools/default-theme-plugin.ts';

describe('chosenDefaultTheme', () => {
  it('is Purple when the host names none', () => {
    expect(chosenDefaultTheme(undefined)).toBe('purple');
    expect(chosenDefaultTheme('')).toBe('purple');
    expect(chosenDefaultTheme('  ')).toBe('purple');
  });

  it('takes every theme, in any case', () => {
    THEMES.forEach((theme) => expect(chosenDefaultTheme(theme)).toBe(theme));
    expect(chosenDefaultTheme(' Campfire ')).toBe('campfire');
  });

  it('stops the build on a name it does not know, listing the themes', () => {
    expect(() => chosenDefaultTheme('campfyre')).toThrow(/campfyre.*purple, campfire, oled/);
  });
});

describe('themeSetting', () => {
  // src/look.ts reads the setting with it: it must agree with the build's check, or the page would switch themes
  // once the app starts.
  it('reads every name the build takes the same way', () => {
    ['campfire', ' Campfire ', 'OLED', 'purple'].forEach((value) =>
      expect(themeSetting(value)).toBe(chosenDefaultTheme(value)),
    );
  });

  it('names no theme for nothing or junk', () => {
    expect(themeSetting(undefined)).toBeUndefined();
    expect(themeSetting('')).toBeUndefined();
    expect(themeSetting('sunset')).toBeUndefined();
    expect(themeSetting(42)).toBeUndefined();
  });
});

describe('withDefaultTheme', () => {
  it("writes the theme on index.html's <html> tag, keeping its language", () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const result = withDefaultTheme(html, 'campfire');
    expect(result).toContain('<html data-default-theme="campfire" lang="en">');
    expect(result.match(/data-default-theme/g)).toHaveLength(1);
  });

  it('refuses a page without an <html> tag', () => {
    expect(() => withDefaultTheme('<htmlish></htmlish>', 'oled')).toThrow(/no <html> tag/);
  });
});
