// The guide for new players (design A, Nick picked it 2026-12-08): the Build screen's steps in the Build screen's
// order (one order for both, Nick 2026-12-11: Armour & weapons before Choices, so weapon masteries are chosen with
// the weapons already on the sheet), each with a card that says what it is and one tip, and Back / Next at its end.
// This file is the pure part: which steps a character gets, when a step counts as done, the ability score
// suggestion, and what the browser keeps (asked once per device, like the look; not synced).
import { POINT_MIN, STANDARD_ARRAY } from '../build/abilities.ts';

/** The guide's steps; most are a Build step of the same name, "scripts" and "ready" are the guide's own. */
export type GuideStep =
  | 'scripts'
  | 'class'
  | 'species'
  | 'background'
  | 'abilities'
  | 'skills'
  | 'feats'
  | 'choices'
  | 'gear'
  | 'spells'
  | 'ready';

/** Every step there is, in the guide's order. */
const STEPS: readonly GuideStep[] = [
  'scripts',
  'class',
  'species',
  'background',
  'abilities',
  'skills',
  'feats',
  'gear',
  'choices',
  'spells',
  'ready',
];

/** What the character's Build information says about the steps it needs. */
export interface StepNeeds {
  /** A class is chosen: before that, the guide can't tell yet whether there are choices or spells. */
  classChosen: boolean;
  /** MPMB knows a spellcasting source (a class, a feat, a species). */
  spells: boolean;
  /** A class feature, the species or a feat left something to choose (open or already chosen). */
  choices: boolean;
  /** A level so far brought a feat (Ability Score Improvement): a starting level of 4 or more. */
  feats: boolean;
}

/**
 * The steps in the guide's order. Left out: Feats unless a level brought one, Choices when there are none,
 * Spells for a character without spells, and Modifiers always. Until a class is chosen Choices counts (every
 * SRD class but the Wizard brings some), so "Step 1 of 9" rarely changes under the player.
 */
export function guideSteps(needs: StepNeeds): GuideStep[] {
  const steps: GuideStep[] = ['scripts', 'class', 'species', 'background', 'abilities', 'skills'];
  if (needs.feats) steps.push('feats');
  steps.push('gear');
  if (needs.choices || !needs.classChosen) steps.push('choices');
  if (needs.spells) steps.push('spells');
  steps.push('ready');
  return steps;
}

/** Where the player is: the remembered step if the character still has it, else the nearest one before it. */
export function placeIn(steps: readonly GuideStep[], wanted: GuideStep | undefined): GuideStep {
  if (wanted && steps.includes(wanted)) return wanted;
  const at = wanted ? STEPS.indexOf(wanted) : 0;
  return [...steps].reverse().find((step) => STEPS.indexOf(step) <= at) ?? steps[0] ?? 'scripts';
}

// ---- The ability score suggestion ----

/** Strength … Charisma, as MPMB's classes name them in `primaryAbility`; the index is the ability's place. */
const ABILITY_NAMES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const [STR, DEX, CON, INT, WIS, CHA] = ABILITY_NAMES.map((_, i) => i) as [
  number,
  number,
  number,
  number,
  number,
  number,
];
/**
 * After the class's own abilities and Constitution: Dexterity (armour class, initiative), Wisdom (Perception,
 * the most common saves), Strength, Charisma, Intelligence. A Fighter gets 15 13 14 8 12 10, as in the mock.
 */
const FALLBACK_ORDER = [DEX, WIS, STR, CHA, INT];
const PLUS_TWO = 2;
const PLUS_ONE = 1;

/**
 * The class's own abilities from MPMB's text, first one first. "Strength or Dexterity" is a choice: the first
 * one counts. "Dexterity and Wisdom" needs both.
 */
export function mainAbilities(primary: string): number[] {
  // The word "or" on its own splits the choices: matches in "Strength or Dexterity", not in "Fort" or "Sword".
  // Try it: https://regex101.com/?regex=%5Cbor%5Cb&flags=i&testString=Strength%20or%20Dexterity%20Fort
  const firstChoice = primary.split(/\bor\b/i)[0] ?? '';
  const words = firstChoice.toLowerCase();
  return ABILITY_NAMES.map((name, i) => ({ i, at: words.indexOf(name) }))
    .filter(({ at }) => at !== -1)
    .sort((a, b) => a.at - b.at)
    .map(({ i }) => i);
}

/** Every ability, most important first for this class: its own, then Constitution, then the fallback order. */
export function abilityOrder(primary: string): number[] {
  const main = mainAbilities(primary);
  return [...main, ...[CON, ...FALLBACK_ORDER].filter((i) => !main.includes(i))];
}

export interface ScoreSuggestion {
  /** The base scores, Strength … Charisma: the standard array. */
  base: number[];
  /** The background's column: +2 and +1 on the two most important abilities the background allows. */
  background: number[];
}

/**
 * The guide's suggestion (Nick's call in the mock, 2026-12-08): the standard array, highest in the class's main
 * ability, then Constitution; the background's +2 and +1 on the same two, as far as the background names them
 * (`allowed`: its abilities, or all six with the house rule "background boosts anywhere").
 */
export function suggestScores(primary: string, allowed: readonly number[]): ScoreSuggestion {
  const order = abilityOrder(primary);
  const base = ABILITY_NAMES.map((_, ability) => STANDARD_ARRAY[order.indexOf(ability)] ?? POINT_MIN);
  const [plus2, plus1] = order.filter((ability) => allowed.includes(ability));
  const background = ABILITY_NAMES.map((_, ability) =>
    ability === plus2 ? PLUS_TWO : ability === plus1 ? PLUS_ONE : 0,
  );
  return { base, background };
}

// ---- What the browser keeps ----

export const GUIDE_KEY = 'mpmb-web.guide';

/** The first step's answer: the free rules only, or add-on scripts too. */
export type Books = 'free' | 'scripts';

/**
 * The starting equipment taken on the Armour & weapons step: the class's option (0 = A), the background's choice,
 * each with the name of the class or background it was taken for.
 */
export interface TakenKits {
  classOption?: number;
  className?: string;
  background?: 'kit' | 'gold';
  backgroundName?: string;
}

/**
 * The picks that still belong to the character's class and background: a kit taken for a class the player changed
 * afterwards (Rogue's A, then Fighter) doesn't mark the new class's A as taken or lock its B.
 */
export function takenFor(taken: TakenKits | undefined, classKits: string | null, background: string | null): TakenKits {
  const now = taken ?? {};
  return {
    ...(now.classOption !== undefined && now.className === classKits ? { classOption: now.classOption } : {}),
    ...(now.background !== undefined && now.backgroundName === background ? { background: now.background } : {}),
  };
}

/** A character the guide is on for. */
export interface Guided {
  step: GuideStep;
  books: Books | null;
  /** Kept so the card shows what was taken and isn't taken twice; the Inventory tab shows the items themselves. */
  kits?: TakenKits;
}

export interface GuideStore {
  /** The question on the first New character was answered on this device. */
  asked: boolean;
  /** The next New character starts with the guide ("Guide me", the switch, "Guide me again"). */
  next: boolean;
  /** The characters the guide is on for, by id, until "Start playing" or the guide is left. */
  characters: Record<string, Guided>;
  /**
   * The first step's answer for every character that gave one, kept after the guide is switched off or ends: the
   * switch turned back on would otherwise show Books as "Not chosen yet" for a character that answered it.
   */
  books: Record<string, Books>;
}

const isStep = (value: unknown): value is GuideStep => STEPS.includes(value as GuideStep);
const isBooks = (value: unknown): value is Books => value === 'free' || value === 'scripts';

/** The kits taken, as far as they read right; nothing when none was taken. */
function kitsOf(value: unknown): { kits?: TakenKits } {
  if (typeof value !== 'object' || value === null) return {};
  const record = value as Record<string, unknown>;
  const option = record['classOption'];
  const className = record['className'];
  const background = record['background'];
  const backgroundName = record['backgroundName'];
  const kits: TakenKits = {
    ...(typeof option === 'number' && Number.isInteger(option) && option >= 0 && typeof className === 'string'
      ? { classOption: option, className }
      : {}),
    ...((background === 'kit' || background === 'gold') && typeof backgroundName === 'string'
      ? { background, backgroundName }
      : {}),
  };
  return Object.keys(kits).length ? { kits } : {};
}

export const EMPTY_GUIDE: GuideStore = { asked: false, next: false, characters: {}, books: {} };

/** Reads what the browser kept; anything it can't read counts as never asked. */
export function parseGuide(text: string | null): GuideStore {
  let stored: unknown = null;
  try {
    stored = text ? JSON.parse(text) : null;
  } catch {
    stored = null;
  }
  if (typeof stored !== 'object' || stored === null) return { ...EMPTY_GUIDE, characters: {}, books: {} };
  const record = stored as Record<string, unknown>;
  const kept = record['characters'];
  const entries = typeof kept === 'object' && kept !== null ? Object.entries(kept as Record<string, unknown>) : [];
  const characters = Object.fromEntries(
    entries.map(([id, value]) => {
      const entry = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
      const books = entry['books'];
      const guided: Guided = {
        step: isStep(entry['step']) ? entry['step'] : 'scripts',
        books: isBooks(books) ? books : null,
        ...kitsOf(entry['kits']),
      };
      return [id, guided];
    }),
  );
  const keptBooks = record['books'];
  const books: Record<string, Books> = Object.fromEntries(
    (typeof keptBooks === 'object' && keptBooks !== null
      ? Object.entries(keptBooks as Record<string, unknown>)
      : []
    ).filter((entry): entry is [string, Books] => isBooks(entry[1])),
  );
  // A character answered before the answers were kept apart: its guide entry still has the answer.
  for (const [id, guided] of Object.entries(characters)) if (guided.books && !books[id]) books[id] = guided.books;
  return { asked: record['asked'] === true, next: record['next'] === true, characters, books };
}

/**
 * The Build screen's switch: on starts the guide for this character at `step`, with the first step's answer it gave
 * before (kept in `books` after the guide was switched off); off ends it. Either way the next New character follows
 * it: a player who switches it off doesn't want it next time.
 */
export function switched(store: GuideStore, id: string, on: boolean, step: GuideStep): GuideStore {
  const { [id]: old, ...others } = store.characters;
  const books = old?.books ?? store.books[id] ?? null;
  const characters = on ? { ...others, [id]: { step, books } } : others;
  return { ...store, asked: true, next: on, characters };
}

/** Where the player is in the guide, or what they answered on its first step (kept for the switch, see above). */
export function updated(store: GuideStore, id: string, change: Partial<Guided>): GuideStore {
  const now = store.characters[id];
  if (!now) return store;
  const books = change.books ? { ...store.books, [id]: change.books } : store.books;
  return { ...store, characters: { ...store.characters, [id]: { ...now, ...change } }, books };
}
