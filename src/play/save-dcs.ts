// The spell save DCs beside the hit points. Page 1 has a box per ability, and MPMB fills it for all classes that cast
// with the ability at once: when a bonus counts for one of them only (an item for druid spells, on a druid who is a
// cleric too), the box shows the lowest. The spell sheet has each class's own DC, the one the Spells tab shows.
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import type { FieldViews } from '../worker/views.ts';
import { ABILITIES, isShown, shown, valueOf } from './read.ts';
import { readSpells } from './spells.ts';

export interface SaveDc {
  /** "16", or "+8" when the players make all rolls. */
  value: string;
  /** Whose DC it is ("Druid", "Cleric"); empty for an ability the player picked by hand. */
  names: string[];
}

/** Page 1's boxes: MPMB has room for two abilities. */
const BOXES = [1, 2];

/**
 * MPMB's keys of the classes and species with a save DC on this ability ("druid", "cleric"), from its bookkeeping: no
 * box on the sheet says it. In MPMB's own notation, not JSON.
 */
function ownersOf(fields: FieldViews, ability: string): string[] {
  // MPMB counts the abilities from 1.
  const number = ABILITIES.findIndex((key) => key === ability) + 1;
  const vars = valueOf(fields, 'CurrentVars.Stringified');
  // The lists by ability, "abi4:["wizard"], abi5:["druid", "cleric"]" from AbilitySaveDcFound:{…}. Try it:
  // https://regex101.com/?regex=AbilitySaveDcFound%3A%5C%7B(%5B%5E%7D%5D*)%5C%7D&testString=AbilitySaveDcFound%3A%7Babi4%3A%5B%22wizard%22%5D%7D
  const found = /AbilitySaveDcFound:\{([^}]*)\}/.exec(vars)?.[1] ?? '';
  // One ability's list: "abi5:["druid", "cleric"]" gives ""druid", "cleric"". Try it:
  // https://regex101.com/?regex=abi5%3A%5C%5B(%5B%5E%5C%5D%5D*)%5C%5D&testString=abi5%3A%5B%22druid%22%2C%20%22cleric%22%5D
  const list = new RegExp(`abi${number}:\\[([^\\]]*)\\]`).exec(found)?.[1] ?? '';
  // The words in quotes, "druid" and "cleric". Try it:
  // https://regex101.com/?regex=%22(%5B%5E%22%5D%2B)%22&flags=g&testString=%22druid%22%2C%20%22cleric%22
  return [...list.matchAll(/"([^"]+)"/g)].flatMap(([, key]) => key ?? []);
}

/** "blood hunter" is "Blood Hunter". */
const titled = (key: string): string => key.replace(/(^|\s)\S/g, (start) => start.toUpperCase());

/** Each different save DC once, with whose it is: one entry for most characters. */
export function readSaveDcs(fields: FieldViews): SaveDc[] {
  const onSpellSheet = new Map(readSpells(fields).map((source) => [source.key, source.dc]));
  const dcs = new Map<string, string[]>();
  const add = (value: string, names: string[]) => dcs.set(value, [...(dcs.get(value) ?? []), ...names]);
  BOXES.filter((n) => isShown(fields, `Spell save DC ${n}`)).forEach((n) => {
    const page1 = shown(fields, `Spell save DC ${n}`);
    if (page1 === '') return;
    // The ability's choice reads "Cha Mod": the field with its modifier.
    const owners = ownersOf(fields, valueOf(fields, `Spell DC ${n} Mod`).split(' ')[0] ?? '');
    if (owners.length === 0) add(page1, []);
    // A class without spells on the sheet (a monk) has page 1's.
    owners.forEach((key) => add(onSpellSheet.get(key) || page1, [titled(key)]));
  });
  return [...dcs].map(([value, names]) => ({ value, names }));
}

/**
 * What a DC's box is called. Beside another one it names its classes, "Druid DC" and "Cleric DC", or nobody could tell
 * which is whose.
 */
export function saveDcLabels(dc: SaveDc, several: boolean, t: Texts): { label: string; short: string } {
  if (!several || dc.names.length === 0) return { label: t.spellSaveDc, short: t.tileSpellDc };
  return {
    label: fill(t.classSaveDc, { name: dc.names.join(', ') }),
    short: fill(t.tileClassDc, { name: dc.names.join('/') }),
  };
}
