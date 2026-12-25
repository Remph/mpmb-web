// The spell save DCs beside the hit points. Page 1 has a box per ability, and MPMB fills it for all classes that cast
// with the ability at once: when a bonus counts for one of them only (an item for druid spells, on a druid who is a
// cleric too), the box shows the lowest. The spell sheet has each class's own DC, the one the Spells tab shows.
import type { FieldViews } from '../worker/views.ts';
import { ABILITIES, isShown, shown, valueOf } from './read.ts';
import { readSpells } from './spells.ts';

/** MPMB's six abilities: its optional seventh (Honor or Sanity) has no class with a save DC. */
type Ability = (typeof ABILITIES)[number];

export interface SaveDc {
  /** "16", or "+8" when the players make all rolls. */
  value: string;
  /**
   * Whose DC it is ("Druid", "Cleric"), with the ability for a class that has two ("Rogue Dex", "Rogue Int"); empty
   * for an ability the player picked by hand.
   */
  names: string[];
}

/** Page 1's boxes: MPMB has room for two abilities. */
const BOXES = [1, 2];

/**
 * MPMB's keys of the classes and species with a save DC on this ability ("druid", "cleric"), from its bookkeeping: no
 * box on the sheet says it. In MPMB's own notation, not JSON.
 */
function ownersOf(fields: FieldViews, ability: Ability): string[] {
  // MPMB counts the abilities from 1.
  const number = ABILITIES.indexOf(ability) + 1;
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

/**
 * Each different save DC once, with whose it is: one entry for most characters. `abilityName` gives the short name of
 * an ability in the player's language.
 */
export function readSaveDcs(fields: FieldViews, abilityName = (key: Ability): string => key): SaveDc[] {
  const onSpellSheet = new Map(readSpells(fields).map((source) => [source.key, source]));
  const dcs = new Map<string, string[]>();
  const add = (value: string, names: string[]) => dcs.set(value, [...(dcs.get(value) ?? []), ...names]);
  BOXES.filter((n) => isShown(fields, `Spell save DC ${n}`)).forEach((n) => {
    const page1 = shown(fields, `Spell save DC ${n}`);
    if (page1 === '') return;
    // The ability's choice reads "Cha Mod": the field with its modifier.
    const ability = ABILITIES.find((key) => valueOf(fields, `Spell DC ${n} Mod`) === `${key} Mod`);
    const owners = ability ? ownersOf(fields, ability) : [];
    if (!ability || owners.length === 0) return add(page1, []);
    owners.forEach((key) => {
      const source = onSpellSheet.get(key);
      const name = titled(key);
      // A class without spells on the sheet (a monk) has page 1's.
      if (!source?.dc) return add(page1, [name]);
      if (!source.ability || source.ability === ability) return add(source.dc, [name]);
      // Two DCs in one class: a rogue's Cunning Strike uses Dexterity, a subclass's spells use Intelligence.
      add(page1, [`${name} ${abilityName(ability)}`]);
      add(source.dc, [`${name} ${abilityName(source.ability)}`]);
    });
  });
  return [...dcs].map(([value, names]) => ({ value, names }));
}
