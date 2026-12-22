// The built index.html without its comments. The live host sends a file of 1,024 bytes or more without the headers of
// public/.htaccess (see live-headers.ts), and without them the page has no Content Security Policy and MPMB's pop-ups
// can't wait for an answer. The comments are for readers of the source, and made up a quarter of the page.
import type { Plugin } from 'vite';

// A comment with the line break and spaces before it, over several lines too: "\n  <!-- a -->" matches, "<title>"
// doesn't. Try it: https://regex101.com/?regex=%28%3F%3A%5Cn%5B%20%5D*%29%3F%3C%21--%5B%5Cs%5CS%5D*%3F--%3E&testString=%3Chead%3E%0A%20%20%3C%21--%20a%20--%3E%0A%20%20%3Ctitle%3E
const COMMENT = /(?:\n[ ]*)?<!--[\s\S]*?-->/g;

export const withoutComments = (html: string): string => html.replace(COMMENT, '');

export const smallPage = (): Plugin => ({
  name: 'mpmb-small-page',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: withoutComments },
});
