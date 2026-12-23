// The emblem a character without a picture has on the start page: by class, from the same icon set as the game master's
// icons (drawn by people, credited in the About window). tools/make-picture-icons.ts names each one's icon and artist
// and writes the outlines, in a small file of their own: the whole set is 300 kB, and the start page needs fifteen.

const CLASSES = [
  'artificer',
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard',
] as const;

/** `other`: a class this list doesn't know (an add-on's), or none yet. `dm`: the game master's slab. */
export type Emblem = (typeof CLASSES)[number] | 'other' | 'dm';

/** The emblem for a class line ("Paladin (Oath of Devotion) 8, Warlock 2"): the class named first counts. */
export function emblemOf(classes: string): Emblem {
  const line = classes.toLowerCase();
  const named = CLASSES.map((key) => ({ key, at: line.indexOf(key) })).filter(({ at }) => at >= 0);
  return named.toSorted((a, b) => a.at - b.at)[0]?.key ?? 'other';
}
