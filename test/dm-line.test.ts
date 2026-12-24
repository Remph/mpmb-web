// The start page's line into the game master's area says how many monsters come with the app. The page doesn't load them
// (they are a script of the area's own), so the number stands in the text and is counted here.
import { expect, it } from 'vitest';
import srdCreatures from '../src/dm/data/srd-creatures.json';
import { ui } from '../src/texts/both.ts';

it('says as many monsters as there are, in both languages', () => {
  Object.values(ui).forEach((t) => expect(t.dmLineText).toContain(` ${srdCreatures.length} `));
});
