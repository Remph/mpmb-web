// Finding a magic item by a name that isn't quite MPMB's: misspelled ("Amulett of Health"), a word short ("Eyes of
// Eagle"), or with the group's own words around it ("Sun Blade (heirloom)"). MPMB's own ParseMagicItem only looks
// for its names inside the typed text: it knows no misspelling and no shortened name, and "Potion of Poison
// Resistence" gives it the Potion of Poison. So names are compared word by word here, and rare words count more:
// "Holding" says which bag it is, "Bag" doesn't.

/** A name an item goes by, and what that name leads to. */
export interface KnownName {
  /** The item's own name; all its names and versions share it. */
  item: string;
  /** The name to compare: the item's, its second one ("Handy Haversack"), or a version's ("Armor +1"). */
  name: string;
  /** The name to look the item up by: a version's own name, else the item's. */
  find: string;
}

export interface SimilarName {
  known: KnownName;
  /**
   * Every typed word is in the known name, give or take a letter: the typed name is only a misspelling or a short form
   * of it. False when it says something more ("Sun Blade (heirloom)", "2 Potions of Healing").
   */
  sameWords: boolean;
}

/** Below this, two names only share a common word or two ("Animated Dagger", "Animated Shield"). */
const SIMILAR = 0.7;
/** In shorter words a letter may be missing, added or swapped, not changed: that makes another word ("bat", "cat"). */
const SHORT_WORD = 4;
/** From this length on a word may have two letters wrong. */
const LONG_WORD = 8;
/** How much a wrong letter takes off a word that otherwise matches. */
const PER_LETTER = 0.1;
/** What a word counts that is only the start of the known one ("hold" for "holding"). */
const STARTED = 0.8;
/** What a typed word the known name lacks counts, against one the typed name lacks. */
const EXTRA = 0.5;
/** Names written without their spaces ("Flametongue") may have a letter wrong for every so many. */
const LETTERS_PER_MISTAKE = 8;
/** Shorter names aren't compared without their spaces. */
const SHORTEST_JOINED = 6;

const SMALL_WORDS = new Set(['a', 'an', 'and', 'from', 'of', 'or', 'the', 'to', 'with']);

/**
 * A name's words in lower case, without accents and apostrophes ("Daern’s" is "daerns"); a plus stays with its number
 * ("+1"). Punctuation splits, and so do the invisible characters MPMB puts into some names.
 * https://regex101.com/?regex=%5C%2B%3F%5B%5Cp%7BL%7D%5Cp%7BN%7D%5D%2B&flags=gu&testString=armor%20%2B1%2C%20bag%20of%20holding
 */
const allWords = (name: string): string[] =>
  name
    .normalize('NFKD')
    .replace(/[\p{M}'’‘´`]/gu, '')
    .toLowerCase()
    .match(/\+?[\p{L}\p{N}]+/gu) ?? [];

const mainWords = (words: string[]): string[] => [...new Set(words.filter((word) => !SMALL_WORDS.has(word)))];

/** A number of its own ("2", "3x"): mostly how many there are, but also a version's ("Spell Scroll (Level 3)"). */
const isCount = (word: string): boolean => /^\d+x?$/.test(word);

/** Letters to add, drop, change or swap with their neighbour to get from one word to the other. */
export function mistakes(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, column) => column);
  for (let row = 1; row <= a.length; row++) {
    const now = [row];
    for (let column = 1; column <= b.length; column++) {
      const same = a[row - 1] === b[column - 1];
      let least = Math.min(last[column]! + 1, now[column - 1]! + 1, last[column - 1]! + (same ? 0 : 1));
      if (row > 1 && column > 1 && a[row - 1] === b[column - 2] && a[row - 2] === b[column - 1])
        least = Math.min(least, before[column - 2]! + 1);
      now.push(least);
    }
    before = last;
    last = now;
  }
  return last[b.length]!;
}

/** Whether two words one mistake apart differ in a changed letter ("bat", "cat"), not a swap ("hat", "aht"). */
const letterChanged = (a: string, b: string): boolean =>
  a.length === b.length && [...a].sort().join('') !== [...b].sort().join('');

/** How well a typed word matches a known one: 1 the same, 0 another word. */
function wordMatch(typed: string, known: string): number {
  if (typed === known) return 1;
  const shorter = Math.min(typed.length, known.length);
  // "+1" is not a misspelled "+2", and a letter no short form of a word.
  if (shorter === 1 || /\d/.test(typed + known)) return 0;
  const wrong = mistakes(typed, known);
  if (shorter < SHORT_WORD) return wrong === 1 && !letterChanged(typed, known) ? 1 - PER_LETTER : 0;
  if (wrong <= (shorter < LONG_WORD ? 1 : 2)) return 1 - wrong * PER_LETTER;
  return known.startsWith(typed) ? STARTED : 0;
}

/** The known name most like the typed one, or null when none is like it. */
export function similarName(typed: string, names: readonly KnownName[]): SimilarName | null {
  const typedAll = allWords(typed);
  // At the start it is how many there are, never which version: "2 Spell Scrolls (Level 1)".
  const counted = isCount(typedAll[0] ?? '');
  const typedWords = mainWords(typedAll.slice(counted ? 1 : 0));
  const typedJoined = typedAll.join('');
  if (typedWords.every(isCount)) return null;

  // In how many items a word is; an item's versions count once, or the armors' "+1" would look common.
  const items = new Map<string, Set<string>>();
  const known = names.map((entry) => ({ entry, all: allWords(entry.name) }));
  known.forEach(({ entry, all }) =>
    mainWords(all).forEach((word) => items.set(word, (items.get(word) ?? new Set()).add(entry.item))),
  );
  const total = new Set(names.map((entry) => entry.item)).size;
  const weight = (word: string): number => Math.log(1 + total / (items.get(word)?.size ?? 1));

  let best: SimilarName | null = null;
  let bestScore = SIMILAR;
  // Whether the best name has words the typed one lacks, and how well every item with all the typed words has them.
  let bestIsLonger = false;
  const holders = new Map<string, number>();
  for (const { entry, all } of known) {
    const words = mainWords(all);
    const left = new Set(typedWords);
    let matched = 0;
    let whole = 0;
    let longer = false;
    let fit = 1;
    for (const word of words) {
      whole += weight(word);
      let match = 0;
      let by = '';
      for (const candidate of left) {
        const here = wordMatch(candidate, word);
        if (here > match) [match, by] = [here, candidate];
      }
      left.delete(by);
      if (match) fit *= match;
      else longer = true;
      matched += match * weight(word);
    }
    if (!whole) continue;
    // A number the known name lacks is no sign of another item, but the typed name does say more.
    const extra = [...left].reduce((sum, word) => sum + (isCount(word) ? 0 : weight(word)), 0);
    let score = (2 * matched) / (whole + matched + EXTRA * extra);
    let sameWords = left.size === 0 && !counted;
    if (left.size === 0) holders.set(entry.item, Math.max(fit, holders.get(entry.item) ?? 0));

    // For the spaces, not the letters: a letter may be wrong only where the typed name has fewer words. Else the words
    // above were the better comparison: "Cloak of the Cat" is no misspelled "Cloak of the Bat", nor is the "B" of "Bag
    // of Holding B" a wrong letter. Not with a number in either: "Ring of Protection +1" would be the Ring of Protection.
    const joined = all.join('');
    const comparable =
      Math.min(typedJoined.length, joined.length) >= SHORTEST_JOINED && !/\d/.test(typedJoined + joined);
    if (score < 1 && comparable) {
      const wrong = mistakes(typedJoined, joined);
      const allowed = typedAll.length < all.length ? typedJoined.length / LETTERS_PER_MISTAKE : 0;
      if (wrong <= allowed && 1 - wrong / typedJoined.length > score) {
        score = 1 - wrong / typedJoined.length;
        sameWords = true;
        longer = false;
      }
    }
    // The first of equals stays: an item comes before its versions.
    if (score > bestScore) {
      best = { known: entry, sameWords };
      bestScore = score;
      bestIsLonger = longer;
    }
  }
  if (!best || !bestIsLonger) return best;
  // "Invisibility" shortens a ring, a potion and a cloak alike: the name doesn't say which it is.
  const fit = holders.get(best.known.item) ?? 0;
  const others = [...holders].filter(([item, theirs]) => item !== best.known.item && theirs >= fit);
  return others.length ? null : best;
}
