// Finding a magic item by a name that isn't quite MPMB's: misspelled ("Amulett of Health"), a word short ("Boots of
// Winterlands"), or with the group's own words around it ("Giant Slayer (lance)"). MPMB's own ParseMagicItem only
// looks for its names inside the typed text: it knows no misspelling and no shortened name, and "Potion of Poison
// Ressistance" gives it the Potion of Poison. So names are compared word by word here, and rare words count more:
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
   * of it. False when it says something more ("Giant Slayer (lance)", "2 Potions of Healing").
   */
  sameWords: boolean;
}

/** Below this, two names only share a common word or two ("Animated Sword", "Animated Shield"). */
const SIMILAR = 0.7;
/** Shorter words have to match exactly: one letter makes another word of them ("rod", "rope"). */
const SHORTEST_MISSPELLED = 4;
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

/** How many ("2", "3x") says nothing about which item it is. */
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

/** How well a typed word matches a known one: 1 the same, 0 another word. */
function wordMatch(typed: string, known: string): number {
  if (typed === known) return 1;
  const shorter = Math.min(typed.length, known.length);
  // "+1" is not a misspelled "+2".
  if (shorter < SHORTEST_MISSPELLED || /\d/.test(typed + known)) return 0;
  const wrong = mistakes(typed, known);
  if (wrong <= (shorter < LONG_WORD ? 1 : 2)) return 1 - wrong * PER_LETTER;
  return known.startsWith(typed) ? STARTED : 0;
}

/** The known name most like the typed one, or null when none is like it. */
export function similarName(typed: string, names: readonly KnownName[]): SimilarName | null {
  const typedAll = allWords(typed);
  const typedMain = mainWords(typedAll);
  const typedWords = typedMain.filter((word) => !isCount(word));
  const typedJoined = typedAll.join('');
  if (!typedWords.length) return null;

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
  for (const { entry, all } of known) {
    const words = mainWords(all);
    const left = new Set(typedWords);
    let matched = 0;
    let whole = 0;
    for (const word of words) {
      whole += weight(word);
      let match = 0;
      let by = '';
      for (const candidate of left) {
        const here = wordMatch(candidate, word);
        if (here > match) [match, by] = [here, candidate];
      }
      left.delete(by);
      matched += match * weight(word);
    }
    if (!whole) continue;
    const extra = [...left].reduce((sum, word) => sum + weight(word), 0);
    let score = (2 * matched) / (whole + matched + EXTRA * extra);
    let sameWords = left.size === 0 && typedWords.length === typedMain.length;

    const joined = all.join('');
    // Not with a number in either: "Ring of Protection +1" would be the Ring of Protection with two letters wrong.
    const comparable =
      Math.min(typedJoined.length, joined.length) >= SHORTEST_JOINED && !/\d/.test(typedJoined + joined);
    if (score < 1 && comparable) {
      const wrong = mistakes(typedJoined, joined);
      if (wrong <= typedJoined.length / LETTERS_PER_MISTAKE && 1 - wrong / typedJoined.length > score) {
        score = 1 - wrong / typedJoined.length;
        sameWords = true;
      }
    }
    // The first of equals stays: an item comes before its versions.
    if (score > bestScore) {
      best = { known: entry, sameWords };
      bestScore = score;
    }
  }
  return best;
}
