// The letters of the admin page and the front page, served by the service itself at /admin/fonts/<name>.woff2: the pages
// may load nothing from elsewhere (ADMIN_HEADERS), and inlining them would send about 200 kB with every button press. The same files
// the app uses (Atkinson Hyperlegible Next for text, Recursive's Casual Latin subset for headings), so the admin
// page looks like the app.
//
// `pnpm build:server` reads the files from node_modules and writes them into the bundle (server/build.ts), since
// the webspace has no node_modules. Outside the bundle (the tests, `node server/main.ts`) they are read from
// node_modules when asked for; without them the page falls back to the system's letters.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Each font's served name and its file in node_modules. */
export const ADMIN_FONT_FILES: Record<string, string> = {
  'text-400': '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-400-normal.woff2',
  'text-700': '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-700-normal.woff2',
  'text-800': '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-800-normal.woff2',
  display: '@fontsource-variable/recursive/files/recursive-latin-casl-normal.woff2',
};

// Filled in by esbuild's `define`: each name's file as base64. `typeof` keeps an unbundled run from throwing.
declare const __ADMIN_FONTS__: Record<string, string> | undefined;
const BUNDLED: Record<string, string> = typeof __ADMIN_FONTS__ === 'object' ? __ADMIN_FONTS__ : {};

/** A font's bytes by its served name, or null for an unknown name or a file that isn't there. */
export function adminFont(name: string): Buffer | null {
  if (!Object.hasOwn(ADMIN_FONT_FILES, name)) return null;
  const bundled = BUNDLED[name];
  if (bundled) return Buffer.from(bundled, 'base64');
  try {
    return readFileSync(join(process.cwd(), 'node_modules', ADMIN_FONT_FILES[name] ?? ''));
  } catch {
    return null;
  }
}

/** The @font-face rules for the page. Latin only: German and English need nothing else. */
export const ADMIN_FONT_FACES = `
  @font-face { font-family: 'Atkinson Hyperlegible Next'; font-weight: 400; font-display: swap;
    src: url(/admin/fonts/text-400.woff2) format('woff2'); }
  @font-face { font-family: 'Atkinson Hyperlegible Next'; font-weight: 700; font-display: swap;
    src: url(/admin/fonts/text-700.woff2) format('woff2'); }
  @font-face { font-family: 'Atkinson Hyperlegible Next'; font-weight: 800; font-display: swap;
    src: url(/admin/fonts/text-800.woff2) format('woff2'); }
  @font-face { font-family: 'Recursive Variable'; font-weight: 300 1000; font-display: swap;
    src: url(/admin/fonts/display.woff2) format('woff2-variations'); }
`;
