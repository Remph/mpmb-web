// The pictures of the service's two pages, served by the service itself: the app's icon for the browser's tab, and the
// maker's logo in the first seat of the front page (front-page.ts). The logo is the maker's own files, byte for byte, so
// their title and author stay in them. Like the fonts (admin-fonts.ts), `pnpm build:server` writes them into the bundle;
// outside it they are read from the repo when asked for.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Each picture's address and its file in the repo. */
export const PICTURE_FILES: Record<string, string> = {
  'favicon.svg': 'public/favicon.svg',
  'logo/light.svg': 'src/logo/remph-icon-round-white-purple.svg',
  'logo/dark.svg': 'src/logo/remph-icon-round-black-orange.svg',
};

// Filled in by esbuild's `define`: each address's file as base64. `typeof` keeps an unbundled run from throwing.
declare const __PICTURES__: Record<string, string> | undefined;
const BUNDLED: Record<string, string> = typeof __PICTURES__ === 'object' ? __PICTURES__ : {};

/** A picture's bytes by its address without the first slash, or null for anything else. */
export function picture(address: string): Buffer | null {
  if (!Object.hasOwn(PICTURE_FILES, address)) return null;
  const bundled = BUNDLED[address];
  if (bundled) return Buffer.from(bundled, 'base64');
  try {
    return readFileSync(join(process.cwd(), PICTURE_FILES[address] ?? ''));
  } catch {
    return null;
  }
}
