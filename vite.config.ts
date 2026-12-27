import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { configDefaults, defineConfig } from 'vitest/config';
import { defaultTheme } from './tools/default-theme-plugin.ts';
import { offline } from './tools/offline-plugin.ts';
import { scriptSize } from './tools/script-size-plugin.ts';
import { smallPage } from './tools/small-page-plugin.ts';

// Cross-origin isolation: the engine worker waits for the answer to a pop-up with Atomics.wait on
// shared memory, which browsers only allow on isolated pages. The live site sends the same headers
// from public/.htaccess.
const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** Where the live app is, under both host names; the live policy names it as the only place scripts come from. */
const LIVE_FOLDER = 'https://remph.de/mpmb/ https://www.remph.de/mpmb/';

/**
 * The live site's Content Security Policy, read from public/.htaccess so `pnpm preview` tests the same
 * one. Not in `pnpm dev`: Vite's dev server needs more (its own live-reload connection). `pnpm preview`
 * runs on localhost, where the live folder's address would block every script: there it reads 'self'
 * (the preview serves nothing but the app). The deploy checks the live answer against the file itself.
 */
function sitePolicy(): string {
  const htaccess = readFileSync(new URL('./public/.htaccess', import.meta.url), 'utf8');
  // The quoted value after the header's name: from `Header always set Content-Security-Policy "a; b"`
  // it takes `a; b`. Try it: https://regex101.com/?regex=Content-Security-Policy%20%22(%5B%5E%22%5D%2B)%22&testString=Header%20always%20set%20Content-Security-Policy%20%22default-src%20%27self%27%22
  const policy = /Content-Security-Policy "([^"]+)"/.exec(htaccess)?.[1];
  if (!policy) throw new Error('public/.htaccess has no Content-Security-Policy header');
  return policy.replaceAll(LIVE_FOLDER, "'self'");
}

// The commit the build comes from, shown and linked on the start page (src/version.ts).
function git(...args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

// A web font file: "recursive-cyrillic-ext-casl-normal.woff2" and "x.woff" match; "logo.svg" doesn't.
// Try it: https://regex101.com/?regex=%5C.woff2%3F%24&testString=recursive-cyrillic-ext-casl-normal.woff2
const FONT_FILE = /\.woff2?$/;

/**
 * How big a script may get before the build fails, in kB. The app's own script is about 665 kB (220 kB gzip), and nobody
 * waits long for it; the limit is there for something big that slips in by mistake, such as the PDF library, which belongs
 * in the engine worker. Don't raise it to get a build through: find what grew (a build with source maps) and load what
 * play doesn't need at once on demand, as App.svelte does with the Build screen and LagerLine.svelte with the Lager.
 */
const SCRIPT_LIMIT_KB = 700;

/**
 * What the print sheet is made of (the components in src/views/print/ and the text they share with the screen). It is drawn while the
 * browser prints, and Chrome pauses the page then: Svelte's usual way to build a component, from a piece of HTML that
 * passes a Trusted Types callback, throws there and the paper stays empty. Built element by element, it needs no callback.
 */
const DRAWN_WHILE_PRINTING = ['/src/views/print/', '/src/views/play/RichText.svelte'];

export default defineConfig({
  define: {
    __MPMB_WEB_COMMIT__: JSON.stringify(git('rev-parse', 'HEAD')),
    __MPMB_WEB_COMMIT_DATE__: JSON.stringify(git('show', '-s', '--format=%cs', 'HEAD')),
  },
  // Relative asset paths: the app is served from a subfolder of a website,
  // and the exact folder name shouldn't be baked into the build.
  base: './',
  // offline(): the service worker that keeps the built app usable without network (src/offline/sw.ts).
  // defaultTheme(): the host's default theme on index.html for public/look.js (VITE_DEFAULT_THEME).
  // scriptSize(): no script over the limit above. Not in the browser tests' build: its older sheet (src/sheet-versions.ts)
  // brings all of MPMB's scripts along as one file.
  // smallPage(): index.html without its comments, small enough for the host to send its headers.
  plugins: [
    svelte({
      dynamicCompileOptions: ({ filename }) =>
        DRAWN_WHILE_PRINTING.some((part) => filename.replaceAll('\\', '/').includes(part))
          ? { fragments: 'tree' }
          : undefined,
    }),
    defaultTheme(),
    smallPage(),
    process.env['VITE_TEST_OLD_VERSION'] ? null : scriptSize(SCRIPT_LIMIT_KB),
    offline(),
  ],
  server: { headers: ISOLATION_HEADERS },
  preview: { headers: { ...ISOLATION_HEADERS, 'Content-Security-Policy': sitePolicy() } },
  worker: { format: 'es' },
  build: {
    // Fonts always as their own files: Vite would inline a font subset under 4 KB (Recursive's Cyrillic-ext)
    // as a data: URL, which the site's CSP (font-src 'self') blocks. Everything else keeps Vite's default.
    assetsInlineLimit: (file) => (FONT_FILE.test(file) ? false : undefined),
    // scriptSize() does that, and knows what may be big.
    chunkSizeWarningLimit: Infinity,
  },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'server/**/*.test.ts'],
    // Claude Code keeps other sessions' git worktrees (whole copies of the repo) in .claude/worktrees/;
    // their tests belong to their own runs, never to this one.
    exclude: [...configDefaults.exclude, '.claude/worktrees/**'],
  },
});
