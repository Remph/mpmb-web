// The maker's logo goes into the app exactly as it was drawn: with its title and maker in the file, and without the
// origin stamp some tools add to a picture they save.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const FOLDER = 'src/logo';

// A stamp's own words: "c2pa" (the standard's name) or "caBX" (its block in a PNG) match, "cc:Agent" doesn't.
// Try it: https://regex101.com/?regex=c2pa%7Ccabx&flags=i&testString=urn%3Ac2pa%3A1234
const ORIGIN_STAMP = /c2pa|cabx/i;

test.each(readdirSync(FOLDER))('%s names its title and maker, and carries no origin stamp', (file) => {
  const svg = readFileSync(`${FOLDER}/${file}`, 'utf8');
  expect(svg).toContain('<dc:title>Logo Remph</dc:title>');
  expect(svg).toContain('<dc:creator><cc:Agent><dc:title>Remph</dc:title></cc:Agent></dc:creator>');
  expect(svg).not.toMatch(ORIGIN_STAMP);
});
