// The Vite plugin behind slow mode (vite.slow.config.ts): it puts e2e/slow-mode/browser.ts into the test build as
// `slow-mode.js` and loads it first in index.html. Built into the app's own files, not added by each test, so slow mode
// reaches every page the tests open: a reload, a second browser (sync, Lager, DM campaign), the offline service
// worker's copy. The normal build never has it.
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import type { Plugin } from 'vite';

/** The delays when the environment names none, in milliseconds. Like the reviews' probes that found the flakes. */
const DEFAULT_STORAGE_MS = 1500;
const DEFAULT_ENGINE_MS = 250;

const FILE = 'slow-mode.js';

/** A whole number of milliseconds from the environment, or `fallback`. */
function ms(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number of milliseconds, not "${value}"`);
  return n;
}

export function slowMode(): Plugin {
  return {
    name: 'mpmb-e2e-slow-mode',
    apply: 'build',
    generateBundle() {
      const settings = {
        storageMs: ms('E2E_SLOW_STORAGE_MS', DEFAULT_STORAGE_MS),
        engineMs: ms('E2E_SLOW_ENGINE_MS', DEFAULT_ENGINE_MS),
      };
      const script = buildSync({
        entryPoints: [fileURLToPath(new URL('./browser.ts', import.meta.url))],
        bundle: true,
        format: 'iife',
        target: 'es2022',
        write: false,
      }).outputFiles[0].text;
      this.emitFile({
        type: 'asset',
        fileName: FILE,
        source: `window.__MPMB_SLOW__ = ${JSON.stringify(settings)};\n${script}`,
      });
    },
    // A classic script in front of everything: it runs before the app's module script, which waits for the page.
    transformIndexHtml: () => [{ tag: 'script', attrs: { src: `./${FILE}` }, injectTo: 'head-prepend' }],
  };
}
