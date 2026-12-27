import { describe, expect, it } from 'vitest';
import { tooBig } from '../tools/script-size-plugin.ts';

const script = (file: string, kb: number, ...modules: string[]) => ({ file, code: 'x'.repeat(kb * 1000), modules });

describe('the limit for a built script', () => {
  it('names the scripts over it, with their sizes', () => {
    const scripts = [script('index.js', 11, '/app/src/main.ts'), script('BuildView.js', 10, '/app/src/build.ts')];
    expect(tooBig(scripts, 10)).toEqual(['index.js (11 kB)']);
  });

  it("counts bytes, not letters, and doesn't round a script under the limit", () => {
    expect(tooBig([{ file: 'de.js', code: 'ä'.repeat(5001), modules: ['/app/src/texts/de.ts'] }], 10)).toEqual([
      'de.js (11 kB)',
    ]);
  });

  it("lets the sheet's form through, also on Windows, but not together with something else", () => {
    const form = 'C:\\app\\src\\engine\\data\\colorful-a4.json';
    expect(tooBig([script('form.js', 20, form)], 10)).toEqual([]);
    expect(tooBig([script('form.js', 20, form, 'C:\\app\\src\\main.ts')], 10)).toEqual(['form.js (20 kB)']);
    expect(tooBig([script('empty.js', 20)], 10)).toEqual(['empty.js (20 kB)']);
  });
});
