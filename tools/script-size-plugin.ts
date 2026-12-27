// Stops a build whose scripts grew too big. Vite only warns, and a warning in every build is one nobody reads: the main
// script once stayed over the limit for days, and something big slipping in by mistake would have gone unseen.
import type { Plugin } from 'vite';

/** Bytes in a kB, as Vite counts them in its list of the built files. */
const KB = 1000;

/**
 * The sheet's form, one file per version of MPMB's sheet: data that can't be cut, loaded only with a character.
 * Matches "/app/src/engine/data/colorful-a4.json"; doesn't match "/app/src/dm/data/srd-creatures.json".
 * Try it: https://regex101.com/?regex=%5C%2Fcolorful-a4%5C.json%24&testString=%2Fapp%2Fsrc%2Fengine%2Fdata%2Fcolorful-a4.json
 */
const SHEET_FORM = /\/colorful-a4\.json$/;

interface BuiltScript {
  file: string;
  code: string;
  /** The files it was made of. */
  modules: readonly string[];
}

/** The scripts over the limit, each with its size: "assets/index-1234.js (731 kB)". */
export const tooBig = (scripts: readonly BuiltScript[], limitKb: number): string[] =>
  scripts
    .filter(({ modules }) => !modules.length || !modules.every((id) => SHEET_FORM.test(id.replaceAll('\\', '/'))))
    .map(({ file, code }) => ({ file, kb: Buffer.byteLength(code) / KB }))
    .filter(({ kb }) => kb > limitKb)
    .map(({ file, kb }) => `${file} (${Math.ceil(kb)} kB)`);

/** The engine's worker isn't among them: Vite builds it on its own, and it holds all of MPMB's scripts. */
export const scriptSize = (limitKb: number): Plugin => ({
  name: 'mpmb-script-size',
  apply: 'build',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const scripts = Object.values(bundle).flatMap((built) =>
      built.type === 'chunk' ? [{ file: built.fileName, code: built.code, modules: built.moduleIds }] : [],
    );
    const big = tooBig(scripts, limitKb);
    if (big.length)
      this.error(
        `Too big, the limit is ${limitKb} kB: ${big.join(', ')}. Find what grew, and load what isn't needed at once on ` +
          'demand (SCRIPT_LIMIT_KB in vite.config.ts says how).',
      );
  },
});
