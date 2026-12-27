// The maker's logo on the front page (front-page.ts), served at /logo/<name>.svg: the drawings the app's credits show,
// byte for byte, so their title and author stay in them. Like the fonts (admin-fonts.ts), `pnpm build:server` writes
// them into the bundle; outside it they are read from the repo when asked for.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Each picture's served name (the ground it is drawn for) and its file in src/logo. */
export const LOGO_FILES: Record<string, string> = {
  light: 'remph-logo-for-light.svg',
  dark: 'logo-for-dark.svg',
};

// Filled in by esbuild's `define`: each name's file as base64. `typeof` keeps an unbundled run from throwing.
declare const __LOGO__: Record<string, string> | undefined;
const BUNDLED: Record<string, string> = typeof __LOGO__ === 'object' ? __LOGO__ : {};

/** A picture's bytes by its served name, or null for an unknown name or a file that isn't there. */
export function logo(name: string): Buffer | null {
  if (!Object.hasOwn(LOGO_FILES, name)) return null;
  const bundled = BUNDLED[name];
  if (bundled) return Buffer.from(bundled, 'base64');
  try {
    return readFileSync(join(process.cwd(), 'src/logo', LOGO_FILES[name] ?? ''));
  } catch {
    return null;
  }
}
