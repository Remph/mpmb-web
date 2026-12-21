// The host's default theme (VITE_DEFAULT_THEME, docs/self-hosting.md) for the first paint. public/look.js is
// copied as it is, so the build can't write the choice into it; the build puts it on index.html's <html> as
// data-default-theme instead, where look.js reads it. The app's own code reads the same setting from
// import.meta.env (src/look.ts).
import type { Plugin } from 'vite';
import { chosenDefaultTheme, DEFAULT_THEME_SETTING, type Theme } from '../src/themes.ts';

// The opening <html> tag: `<html lang="en">` matches; `<htmlish>` and `</html>` don't.
// Try it: https://regex101.com/?regex=%3Chtml%28%3F%3D%5B%5Cs%3E%5D%29&testString=%3Chtml%20lang%3D%22en%22%3E%20%3Chtmlish%3E%20%3C%2Fhtml%3E
const HTML_TAG = /<html(?=[\s>])/;

/** index.html with the default theme on its <html> tag. */
export function withDefaultTheme(html: string, theme: Theme): string {
  if (!HTML_TAG.test(html)) throw new Error('index.html has no <html> tag for the default theme');
  return html.replace(HTML_TAG, `<html data-default-theme="${theme}"`);
}

export function defaultTheme(): Plugin {
  let theme: Theme | undefined;
  return {
    name: 'mpmb-default-theme',
    // Checked once the settings (environment and .env files) are read, so a wrong name stops the build at once.
    configResolved(config) {
      theme = chosenDefaultTheme(config.env[DEFAULT_THEME_SETTING] as string | undefined);
    },
    transformIndexHtml(html) {
      return withDefaultTheme(html, theme ?? chosenDefaultTheme(undefined));
    },
  };
}
