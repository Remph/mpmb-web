// The built index.html without its comments. The live host sends a file of 1,024 bytes or more without the headers of
// public/.htaccess (see live-headers.ts), and without them the page has no Content Security Policy and MPMB's pop-ups
// can't wait for an answer. The comments are for readers of the source, and made up a quarter of the page.
import type { Plugin } from 'vite';

// A comment with the line break and spaces before it, over several lines too: "\n  <!-- a -->" matches, "<title>"
// doesn't. Try it: https://regex101.com/?regex=%28%3F%3A%5Cn%5B%20%5D*%29%3F%3C%21--%5B%5Cs%5CS%5D*%3F--%3E&testString=%3Chead%3E%0A%20%20%3C%21--%20a%20--%3E%0A%20%20%3Ctitle%3E
const COMMENT = /(?:\n[ ]*)?<!--[\s\S]*?-->/g;

export const withoutComments = (html: string): string => html.replace(COMMENT, '');

/** The size scripts/deploy.sh still uploads (page_max there): a little under the host's limit. */
const PAGE_MAX = 1000;

/**
 * The page as it goes online. A page that got too big fails the build and not only the deploy, which comes after the
 * merge. It grows without anybody touching it: the bundler can put what two scripts share into files of their own, and
 * each gets a tag on the page.
 */
export function pageToHost(html: string): string {
  const page = withoutComments(html);
  const size = Buffer.byteLength(page);
  if (size > PAGE_MAX)
    throw new Error(
      `index.html is ${size} bytes; above ${PAGE_MAX} the host may send it without its security headers. ` +
        'If the build added <link> tags, see which scripts share code now.',
    );
  return page;
}

export const smallPage = (): Plugin => ({
  name: 'mpmb-small-page',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: pageToHost },
});
