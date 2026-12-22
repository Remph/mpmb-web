// Monsters from Foundry VTT: a game master's own monster, made in Foundry's D&D 5e system (dnd5e 4 and
// later; checked against 6.1.2), brought in from the file Foundry writes for an actor ("Export Data"). That file
// holds what was typed in, not what Foundry shows: to hit, save DCs, damage averages and armour class are worked
// out here as the system does (an ability modifier plus the proficiency bonus of the challenge rating), and the
// text's enrichers ("[[/attack extended]]", "[[/damage average]]", "@UUID[…]{Scorching Ray}") are written out the
// way a stat block reads them. What can't be worked out keeps its own words rather than vanishing.
import { isObj, list, num, text, type Obj } from './file.ts';
import { ABILITIES, averageOf, modifier, signed } from './monster.ts';
import type { Ability, Defence, Entry, Group, GroupKind, Monster } from './monster.ts';

/** Why a file brings no monster from Foundry. */
export type FoundryProblem = 'notJson' | 'notFoundry';

export interface FoundryLoaded {
  monsters: Monster[];
  /** Actors in the file that aren't monsters (a player character, a vehicle) or couldn't be read. */
  skipped: number;
}

const SIZES: Record<string, string> = {
  tiny: 'Tiny',
  sm: 'Small',
  med: 'Medium',
  lg: 'Large',
  huge: 'Huge',
  grg: 'Gargantuan',
};

const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

const SKILLS: Record<string, string> = {
  acr: 'Acrobatics',
  ani: 'Animal Handling',
  arc: 'Arcana',
  ath: 'Athletics',
  dec: 'Deception',
  his: 'History',
  ins: 'Insight',
  itm: 'Intimidation',
  inv: 'Investigation',
  med: 'Medicine',
  nat: 'Nature',
  prc: 'Perception',
  prf: 'Performance',
  per: 'Persuasion',
  rel: 'Religion',
  slt: 'Sleight of Hand',
  ste: 'Stealth',
  sur: 'Survival',
};

/** Which box an item goes into, by how it is used; anything else (passive, special) is a trait. */
const ACTIVATIONS: Record<string, GroupKind> = {
  action: 'actions',
  bonus: 'bonus',
  reaction: 'reactions',
  legendary: 'legendary',
  lair: 'lair',
};

const SENSES = ['blindsight', 'darkvision', 'tremorsense', 'truesight'] as const;
const MOVES = ['walk', 'burrow', 'climb', 'fly', 'swim'] as const;

/** The rules' numbers: proficiency starts at +2 and grows every 4 challenge ratings; a DC is 8 + bonus. */
const MIN_PROFICIENCY = 2;
const CR_PER_STEP = 4;
const SAVE_DC_BASE = 8;
const PASSIVE_BASE = 10;
const UNARMORED = 10;
/** Mage Armor and draconic resilience: 13 + Dexterity. */
const MAGE_ARMOR = 13;
/** Kinds of worn armour (a shield is counted on top). */
const ARMOUR_KINDS = new Set(['light', 'medium', 'heavy']);
/** dnd5e 6's ways to work out the armour class when an actor names none. */
const DEFAULT_CALCS = ['unarmored', 'armored'];
/** Medium armour adds at most +2 of Dexterity unless the armour says otherwise. */
const MEDIUM_DEX_CAP = 2;
const DEFAULT_REACH = 5;
/** A weapon with the Reach property reaches 10 feet when its own reach isn't typed in. */
const LONG_REACH = 10;
/** Challenge ratings below 1, as a stat block writes them. */
const FRACTIONS: Record<string, string> = { '0.125': '1/8', '0.25': '1/4', '0.5': '1/2' };

// An enricher: "[[/attack extended]]", "[[lookup @name lowercase]]{monster}", "[[/item .mmBite]]". Its command,
// the rest inside the brackets, and the words after it in braces. Doesn't match "[x]". The command ends where its
// letters end ((?![a-z])), so an unclosed "[[aaaa…" in a hostile file isn't tried split in every possible place.
// Try it: https://regex101.com/?regex=%5C%5B%5C%5B%28%5C%2F%3F%5Ba-z%5D%2B%29%28%3F%21%5Ba-z%5D%29%28%5B%5E%5C%5D%5D%2A%29%5C%5D%5C%5D%28%3F%3A%5C%7B%28%5B%5E%7D%5D%2A%29%5C%7D%29%3F&flags=gi&testString=%5B%5B%2Fattack%20extended%5D%5D%20%5B%5Blookup%20%40name%20lowercase%5D%5D%7Bmonster%7D%20%5Bx%5D
const ENRICHER = /\[\[(\/?[a-z]+)(?![a-z])([^\]]*)\]\](?:\{([^}]*)\})?/gi;
// A link to another document: "@UUID[Compendium.dnd5e.spells24.Item.x]{Scorching Ray}"; its words are the label.
// Doesn't match "@name".
// Try it: https://regex101.com/?regex=%40%28%3F%3AUUID%7CCompendium%7CItem%7CActor%7CJournalEntry%29%5C%5B%28%5B%5E%5C%5D%5D%2A%29%5C%5D%28%3F%3A%5C%7B%28%5B%5E%7D%5D%2A%29%5C%7D%29%3F&flags=g&testString=%40UUID%5BCompendium.dnd5e.spells24.Item.x%5D%7BScorching%20Ray%7D%20%40name
const DOC_LINK = /@(?:UUID|Compendium|Item|Actor|JournalEntry)\[([^\]]*)\](?:\{([^}]*)\})?/g;
// A rules reference: "&Reference[Disengage]", "&Reference[prone apply=false]{Prone}". Doesn't match "Reference".
// The options after the key must start with a space: with two runs that could both take the same letters, an
// unclosed "&Reference[&Reference[…" took 86 s on a 20,000-letter text (each split tried at each start).
// Try it: https://regex101.com/?regex=%26Reference%5C%5B%28%5B%5E%5C%5D%5Cs%5D%2A%29%28%3F%3A%5Cs%5B%5E%5C%5D%5D%2A%29%3F%5C%5D%28%3F%3A%5C%7B%28%5B%5E%7D%5D%2A%29%5C%7D%29%3F&flags=g&testString=%26Reference%5BDisengage%5D%20%26Reference%5Bprone%20apply%3Dfalse%5D%7BProne%7D%20Reference
const REFERENCE = /&Reference\[([^\]\s]*)(?:\s[^\]]*)?\](?:\{([^}]*)\})?/g;
// A page shown inside the text: "@Embed[Compendium.x caption=false]", dropped. Doesn't match "@UUID[x]".
// Try it: https://regex101.com/?regex=%40Embed%5C%5B%5B%5E%5C%5D%5D%2A%5C%5D%28%3F%3A%5C%7B%5B%5E%7D%5D%2A%5C%7D%29%3F&flags=g&testString=%40Embed%5BCompendium.x%20caption%3Dfalse%5D%20%40UUID%5Bx%5D
const EMBED = /@Embed\[[^\]]*\](?:\{[^}]*\})?/g;
// White space just inside a closing emphasis: "<em>Failure: </em>", moved outside so the mark stays whole.
// Doesn't match "<em>Hit:</em> 5".
// Try it: https://regex101.com/?regex=%28%5Cs%2B%29%28%3C%5C%2F%28%3F%3Aem%7Ci%7Cstrong%7Cb%29%3E%29&flags=gi&testString=%3Cem%3EFailure%3A%20%3C%2Fem%3Ex%20%3Cem%3EHit%3A%3C%2Fem%3E%205
const SPACE_BEFORE_CLOSE = /(\s+)(<\/(?:em|i|strong|b)>)/gi;
// A paragraph's or line's end: "</p><p>", "<br>", "</li>". Doesn't match "<em>".
// Try it: https://regex101.com/?regex=%3C%5C%2Fp%3E%5Cs%2A%3Cp%5B%5E%3E%5D%2A%3E%7C%3Cbr%5Cs%2A%5C%2F%3F%3E%7C%3C%5C%2F%28%3F%3Ali%7Ch%5Cd%7Cdiv%7Ctr%29%3E&flags=gi&testString=a%3C%2Fp%3E%3Cp%3Eb%3Cbr%3Ec%3C%2Fli%3E%20%3Cem%3E
const BREAKS = /<\/p>\s*<p[^>]*>|<br\s*\/?>|<\/(?:li|h\d|div|tr)>/gi;
// A list item's start: "<li>". Doesn't match "<link>".
// Try it: https://regex101.com/?regex=%3Cli%5B%5E%3E%5D%2A%3E&flags=gi&testString=%3Cli%3E%20%3Clink%3E
const LIST_ITEM = /<li[^>]*>/gi;
// Emphasis and bold: "<em>", "</strong>". Doesn't match "<embed>".
// Try it: https://regex101.com/?regex=%3C%5C%2F%3F%28%3F%3Aem%7Ci%29%3E&flags=gi&testString=%3Cem%3Ea%3C%2Fem%3E%20%3Cembed%3E
const EMPHASIS = /<\/?(?:em|i)>/gi;
// Bold: "<strong>", "</b>". Doesn't match "<br>".
// Try it: https://regex101.com/?regex=%3C%5C%2F%3F%28%3F%3Astrong%7Cb%29%3E&flags=gi&testString=%3Cstrong%3Ea%3C%2Fb%3E%20%3Cbr%3E
const STRONG = /<\/?(?:strong|b)>/gi;
// Any other tag: "<p class="feature">", "</span>". Doesn't match "a < b".
// Try it: https://regex101.com/?regex=%3C%5C%2F%3F%5Ba-z%5D%5B%5E%3E%5D%2A%3E&flags=gi&testString=%3Cp%20class%3D%22feature%22%3Ea%3C%2Fspan%3E%20a%20%3C%20b
const TAG = /<\/?[a-z][^>]*>/gi;
// A named or numbered character: "&amp;", "&#8211;", "&#x2013;". Doesn't match "& co".
// Try it: https://regex101.com/?regex=%26%28%23x%5B0-9a-f%5D%2B%7C%23%5Cd%2B%7C%5Ba-z%5D%2B%29%3B&flags=gi&testString=%26amp%3B%20%26%238211%3B%20%26%23x2013%3B%20%26%20co
const ENTITY = /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi;
// Spaces and tabs in a row, not line breaks: "a   b". Doesn't match "a b".
// Try it: https://regex101.com/?regex=%5B%20%5Ct%C2%A0%5D%7B2%2C%7D&flags=g&testString=a%20%20%20b%20a%20b
const SPACES = /[ \t ]{2,}/g;
// A dice formula Foundry writes with spaces: "21d10 + 84". Doesn't match "21d10+84".
// Try it: https://regex101.com/?regex=%5Cs%2B&flags=g&testString=21d10%20%2B%2084
const FORMULA_SPACES = /\s+/g;
// Simple sums Foundry allows in a bonus once its terms are numbers: "6 * 2", "2 + 3", "-1". Doesn't match "1d4".
// Try it: https://regex101.com/?regex=%5E%5B%5Cd%5Cs%2B%2A-%5D%2B%24&testString=6%20%2A%202
const SUM = /^[\d\s+*-]+$/;
// One term of a sum with its sign: "+6 * 2" in "3+6 * 2". Doesn't match "".
// Try it: https://regex101.com/?regex=%5B%2B-%5D%3F%5B%5E%2B-%5D%2B&flags=g&testString=3%2B6%20%2A%202
const TERM = /[+-]?[^+-]+/g;
// A reference to the creature's numbers in a formula: "@prof", "@abilities.dex.mod". Doesn't match "prof".
// Try it: https://regex101.com/?regex=%40%28prof%7Cabilities%5C.%28str%7Cdex%7Ccon%7Cint%7Cwis%7Ccha%29%5C.mod%7Cmod%29%5Cb&flags=g&testString=%40prof%20%2A%202%20%2B%20%40abilities.dex.mod%20prof
const AT_VALUE = /@(prof|abilities\.(str|dex|con|int|wis|cha)\.mod|mod)\b/g;
// An option of an enricher: "type=fire", "dc=15". Doesn't match "average".
// Try it: https://regex101.com/?regex=%5E%28%5Ba-z%5D%2B%29%3D%28.%2A%29%24&flags=i&testString=type%3Dfire
const OPTION = /^([a-z]+)=(.*)$/i;
// A roll's label or a "#" comment: "2d6#HP Max Decrease" -> "2d6". Doesn't match "2d6".
// Try it: https://regex101.com/?regex=%23.%2A%24&testString=2d6%23HP%20Max%20Decrease
const ROLL_LABEL = /#.*$/;
// Dice modifiers Foundry knows that a stat block doesn't show: "cs5" in "1d6cs5". Doesn't match "1d6".
// Try it: https://regex101.com/?regex=%28%5Cd%29%28%3F%3Acs%7Ccf%7Ckh%7Ckl%7Cr%7Cx%7Cmin%7Cmax%29%5B%3C%3E%3D%5D%2A%5Cd%2A&flags=gi&testString=1d6cs5%201d6
const ROLL_MODIFIER = /(\d)(?:cs|cf|kh|kl|r|x|min|max)[<>=]*\d*/gi;
// An award: "25GP", "100gp". Doesn't match "gp".
// Try it: https://regex101.com/?regex=%5E%28%5Cd%2B%29%5Cs%2A%28%5Ba-z%5D%2B%29%24&flags=i&testString=25GP
const AWARD = /^(\d+)\s*([a-z]+)$/i;

type Activity = Obj;

interface Context {
  /** The monster's name in the text ("the goblin boss"). */
  name: string;
  proficiency: number;
  mods: Record<Ability, number>;
  spellAbility: Ability | null;
  items: Obj[];
  system: Obj;
}

const obj = (value: unknown): Obj => (isObj(value) ? value : {});
/**
 * A table's own entry for a key from the file, or undefined. A plain `TABLE[key]` answers "constructor" or
 * "toString" from the file with a function from Object's prototype, which then landed in the text.
 */
const own = <T>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;
/** "fire" -> "Fire", "sleight of hand" -> "Sleight Of Hand": Foundry's keys as a stat block's words. */
const words = (value: string): string =>
  value
    .split(' ')
    .map((word) => (word ? `${word[0]?.toUpperCase() ?? ''}${word.slice(1)}` : word))
    .join(' ');
const isAbility = (value: unknown): value is Ability => ABILITIES.includes(value as Ability);

/** "1/4" for 0.25, "9" for 9, "" when unknown. */
export const crText = (cr: number | null): string => (cr === null ? '' : (FRACTIONS[String(cr)] ?? String(cr)));

/** The proficiency bonus of a challenge rating: +2 up to CR 4, +3 from CR 5, … +9 at CR 29 and 30. */
export const proficiencyOf = (cr: number | null): number =>
  Math.max(MIN_PROFICIENCY, Math.floor((Math.max(cr ?? 0, 1) - 1) / CR_PER_STEP) + MIN_PROFICIENCY);

/**
 * A bonus as Foundry stores it ("@prof * 2", "2", "") as a number; 0 when it is empty or more than a small sum
 * (dice in a bonus aren't shown on a stat block).
 */
export function bonusOf(formula: unknown, context: Pick<Context, 'proficiency' | 'mods'>, mod = 0): number {
  const raw = typeof formula === 'number' ? String(formula) : text(formula);
  const filled = filledIn(raw, context, mod);
  if (!filled.trim() || !SUM.test(filled)) return 0;
  return (filled.replace(FORMULA_SPACES, '').match(TERM) ?? []).reduce((sum, term) => {
    const sign = term.startsWith('-') ? -1 : 1;
    const body = term.startsWith('+') || term.startsWith('-') ? term.slice(1) : term;
    const factors = body.split('*').map(Number);
    const product = factors.reduce((all, factor) => all * factor, 1);
    return Number.isFinite(product) ? sum + sign * product : sum;
  }, 0);
}

/** "@prof", "@mod" and "@abilities.dex.mod" in a formula as the creature's numbers: "1d6+@mod" -> "1d6+4". */
function filledIn(formula: string, context: Pick<Context, 'proficiency' | 'mods'>, mod = 0): string {
  const value = (what: string, ability?: Ability): number => {
    if (what === 'prof') return context.proficiency;
    if (what === 'mod') return mod;
    return context.mods[ability ?? 'str'];
  };
  return formula.replace(AT_VALUE, (_, what: string, ability?: Ability) => String(value(what, ability)));
}

// A die in a formula: "d6" in "1d6+2". Doesn't match "12".
// Try it: https://regex101.com/?regex=d%5Cd&flags=i&testString=1d6%2B2%2012
const DIE = /d\d/i;

/** Item activities in the order Foundry lists them (dnd5e 4 and later). */
const activitiesOf = (item: Obj): Activity[] => Object.values(obj(obj(item.system).activities)).filter(isObj);

const activityById = (context: Context, id: string): { item: Obj; activity: Activity } | null =>
  context.items.reduce<{ item: Obj; activity: Activity } | null>((found, item) => {
    if (found) return found;
    const activity = activitiesOf(item).find((a) => a._id === id || a.id === id);
    return activity ? { item, activity } : null;
  }, null);

/** A damage type as a stat block writes it: "Slashing". */
const typeWords = (types: unknown): string =>
  list(types)
    .map((type) => words(text(type)))
    .filter(Boolean)
    .join(' or ');

interface DamagePart {
  dice: string;
  bonus: number;
  type: string;
}

/** "5 (1d6 + 2) Slashing", "40 Fire", "2 (1d4) Piercing". */
function partText(part: DamagePart): string {
  const dice = part.dice
    ? `${part.dice}${part.bonus ? ` ${part.bonus < 0 ? '−' : '+'} ${Math.abs(part.bonus)}` : ''}`
    : '';
  const average = part.dice
    ? averageOf(`${part.dice}${part.bonus ? `${part.bonus < 0 ? '-' : '+'}${Math.abs(part.bonus)}` : ''}`)
    : null;
  // A formula the average can't be worked out of ("1d6 + @scale.x") is shown as written rather than as "0".
  const averaged = average !== null ? `${average} (${dice})` : dice;
  const shown = dice ? averaged : String(part.bonus);
  return `${shown}${part.type ? ` ${part.type}` : ''}`;
}

/** A Foundry damage part ({number, denomination, bonus, types, custom}) as dice, a flat bonus and a type. */
function damagePart(value: unknown, context: Context, mod: number): DamagePart | null {
  const part = obj(value);
  const custom = obj(part.custom);
  const type = typeWords(part.types);
  if (custom.enabled === true) {
    const formula = filledIn(text(custom.formula).replace(FORMULA_SPACES, ''), context, mod);
    return formula ? { dice: formula, bonus: 0, type } : null;
  }
  const count = num(part.number);
  const die = num(part.denomination);
  const bonus = bonusOf(part.bonus, context, mod);
  if (!count || !die) return bonus ? { dice: '', bonus, type } : null;
  return { dice: `${count}d${die}`, bonus, type };
}

/** Weapon types and the attack they make (dnd5e's weaponTypeMap): a thrown spear still uses Strength. */
const WEAPON_ATTACKS: Record<string, 'melee' | 'ranged'> = {
  simpleM: 'melee',
  martialM: 'melee',
  simpleR: 'ranged',
  martialR: 'ranged',
  siege: 'ranged',
};

/**
 * The ability an attack uses, as dnd5e picks it: its own pick; a spell attack the spellcasting ability; a finesse
 * or NATURAL weapon (most monsters' bites and claws) the better of Strength and Dexterity; a weapon by its type
 * (melee: Strength, also thrown); else Strength in melee and Dexterity at range. "none": no ability at all.
 */
function attackAbility(item: Obj, activity: Activity, context: Context): Ability | null {
  const attack = obj(activity.attack);
  if (attack.ability === 'none') return null;
  if (isAbility(attack.ability)) return attack.ability;
  const kind = obj(attack.type);
  if (kind.classification === 'spell') return context.spellAbility ?? 'int';
  const system = obj(item.system);
  const better: Ability = context.mods.dex > context.mods.str ? 'dex' : 'str';
  if (item.type === 'weapon') {
    if (list(system.properties).includes('fin') || obj(system.type).value === 'natural') return better;
    const weaponAttack = own(WEAPON_ATTACKS, text(obj(system.type).value));
    if (weaponAttack) return weaponAttack === 'ranged' ? 'dex' : 'str';
  }
  return kind.value === 'ranged' ? 'dex' : 'str';
}

const isMelee = (activity: Activity): boolean => obj(obj(activity.attack).type).value !== 'ranged';

/** "+4": the attack's to hit. */
function attackBonus(item: Obj, activity: Activity, context: Context): number {
  const attack = obj(activity.attack);
  const own = bonusOf(attack.bonus, context);
  if (attack.flat === true) return own;
  const ability = attackAbility(item, activity, context);
  return (
    (ability ? context.mods[ability] : 0) + context.proficiency + own + bonusOf(obj(item.system).magicalBonus, context)
  );
}

/** "reach 5 ft", "range 80/320 ft", or both for a thrown weapon. */
function attackRange(item: Obj, activity: Activity): string {
  const own = obj(activity.range);
  const range = own.override === true ? own : obj(obj(item.system).range);
  const units = text(range.units) || 'ft';
  const props = list(obj(item.system).properties);
  // An empty field comes as null or as '', and Number('') is 0: both mean none given.
  const reach =
    num(Number(range.reach || NaN)) ??
    num(Number(own.value || NaN)) ??
    (props.includes('rch') ? LONG_REACH : DEFAULT_REACH);
  const near = num(Number(range.value || NaN));
  const far = num(Number(range.long || NaN));
  const ranged = near ? `range ${near}${far ? `/${far}` : ''} ${units}` : '';
  if (!isMelee(activity)) return ranged || `range ${reach} ${units}`;
  const thrown = list(obj(item.system).properties).includes('thr') && ranged;
  return `reach ${reach} ${units}${thrown ? ` or ${ranged}` : ''}`;
}

/** "Melee Attack Roll: +4, reach 5 ft" (extended) or "+4". */
function attackText(item: Obj, activity: Activity, context: Context, extended: boolean): string {
  const bonus = signed(attackBonus(item, activity, context));
  if (!extended) return bonus;
  const kind = isMelee(activity) ? 'Melee' : 'Ranged';
  return `${kind} Attack Roll: ${bonus}, ${attackRange(item, activity)}`;
}

/** The damage an activity deals, as parts: a weapon's own damage with the attack's ability, then the extras. */
function activityDamage(item: Obj, activity: Activity, context: Context): DamagePart[] {
  const damage = obj(activity.damage);
  const weapon = item.type === 'weapon' && activity.type === 'attack' && damage.includeBase !== false;
  const ability = activity.type === 'attack' ? attackAbility(item, activity, context) : null;
  const mod = ability ? context.mods[ability] : 0;
  const baseData = obj(obj(obj(item.system).damage).base);
  const base = weapon ? damagePart(baseData, context, mod) : null;
  // dnd5e adds the ability modifier to a weapon's dice, not to a flat number ("1 Piercing") and not twice.
  const flatOrHasMod = !DIE.test(base?.dice ?? '') || text(obj(baseData.custom).formula).includes('@mod');
  const withMod = base ? [{ ...base, bonus: base.bonus + (flatOrHasMod ? 0 : mod) }] : [];
  const parts = list(damage.parts)
    .map((part) => damagePart(part, context, mod))
    .filter((part): part is DamagePart => part !== null);
  return [...withMod, ...parts];
}

/** A DC worked out the way Foundry stores it: from an ability, the spellcasting DC, or a number. */
function dcOf(dc: Obj, context: Context): number | null {
  const calculation = text(dc.calculation);
  if (calculation === 'spellcasting') return spellDc(context);
  if (isAbility(calculation)) return SAVE_DC_BASE + context.proficiency + context.mods[calculation];
  const flat = bonusOf(dc.formula ?? dc.value, context);
  return flat || null;
}

/** "DC 15": a save activity's DC; a "cast" activity uses the monster's spell save DC. */
function saveDc(activity: Activity, context: Context): number | null {
  if (activity.type === 'cast') return spellDc(context);
  return dcOf(obj(obj(activity.save).dc), context);
}

const spellDc = (context: Context): number =>
  SAVE_DC_BASE + context.proficiency + (context.spellAbility ? context.mods[context.spellAbility] : 0);

const abilityList = (value: unknown): string =>
  (Array.isArray(value) ? value : [value])
    .flatMap((v) => text(v).split('|'))
    .filter(isAbility)
    .map((ability) => ABILITY_NAMES[ability])
    .join(' or ');

/** An enricher's words after its command: plain words and key=value options. */
function optionsOf(rest: string): { flags: Set<string>; values: Record<string, string>; plain: string[] } {
  const parts = rest.trim().split(FORMULA_SPACES).filter(Boolean);
  const values = Object.fromEntries(
    parts.flatMap((part) => {
      const match = OPTION.exec(part);
      return match ? [[(match[1] ?? '').toLowerCase(), match[2] ?? '']] : [];
    }),
  );
  const plain = parts.filter((part) => !OPTION.test(part));
  return { flags: new Set(plain.map((p) => p.toLowerCase())), values, plain };
}

/**
 * The activity an enricher speaks for: its activity= option, else the first of the item's activities that fits, as
 * Foundry picks it (an attack for "/attack"; for "/damage" the first attack, damage or save that deals damage).
 */
function targetOf(
  values: Record<string, string>,
  item: Obj | null,
  context: Context,
  fits: (activity: Activity, item: Obj, context: Context) => boolean,
): { item: Obj; activity: Activity } | null {
  const id = values.activity;
  if (id) return activityById(context, id);
  if (!item) return null;
  const activity = activitiesOf(item).find((a) => fits(a, item, context));
  return activity ? { item, activity } : null;
}

const DAMAGING = new Set(['attack', 'damage', 'save']);
const isAttack = (activity: Activity): boolean => activity.type === 'attack';
const isSave = (activity: Activity): boolean => activity.type === 'save';
const isHeal = (activity: Activity): boolean => activity.type === 'heal';
const dealsDamage = (activity: Activity, item: Obj, context: Context): boolean =>
  DAMAGING.has(text(activity.type)) && activityDamage(item, activity, context).length > 0;

const DAMAGE_WORDS = new Set([
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
  'healing',
  'temphp',
]);

// Dice and one flat bonus: "2d6+3", "1d4-1". Doesn't match "2d6+1d4".
// Try it: https://regex101.com/?regex=%5E%28%5Cd%2Ad%5Cd%2B%29%28%5B%2B-%5D%5Cd%2B%29%24&flags=i&testString=2d6%2B3
const DICE_AND_BONUS = /^(\d*d\d+)([+-]\d+)$/i;

/** Words in a damage enricher that aren't part of its formula. */
const DAMAGE_FLAGS = new Set(['average', 'extended', 'temp']);

/**
 * "[[/damage 1d4 slashing average]]", "[[/damage 2d6 + 3 fire]]" or "[[/damage 40 type=fire]]": the formula and type
 * written in it. Like Foundry, every word that isn't a type or a flag belongs to the formula.
 */
function writtenDamage(plain: string[], values: Record<string, string>, context: Context): string | null {
  const formula = plain.filter((p) => !DAMAGE_WORDS.has(p.toLowerCase()) && !DAMAGE_FLAGS.has(p.toLowerCase()));
  if (!formula.length && !values.formula) return null;
  const type = typeWords([
    ...plain.filter((p) => DAMAGE_WORDS.has(p.toLowerCase())),
    ...(values.type ?? '').split('|'),
  ]);
  const raw = [values.formula ?? '', ...formula].join('').replace(FORMULA_SPACES, '');
  const filled = filledIn(raw, context);
  if (SUM.test(filled)) return partText({ dice: '', bonus: bonusOf(filled, context), type });
  // "2d6+3" as dice and a bonus, so it reads "10 (2d6 + 3)" like a worked-out attack.
  const split = DICE_AND_BONUS.exec(filled);
  if (split) return partText({ dice: split[1] ?? '', bonus: Number(split[2]), type });
  return partText({ dice: filled, bonus: 0, type });
}

/** Ability and skill names as a check or save enricher may write them: "dex", "dexterity", "prc", "perception". */
const ABILITY_WORDS: Record<string, Ability> = Object.fromEntries(
  ABILITIES.flatMap((ability) => [
    [ability, ability],
    [ABILITY_NAMES[ability].toLowerCase(), ability],
  ]),
);
const SKILL_WORDS: Record<string, string> = Object.fromEntries(
  Object.entries(SKILLS).flatMap(([key, name]) => [
    [key, name],
    [name.toLowerCase().replaceAll(' ', '-'), name],
  ]),
);
// A DC written as a plain word: "15". Doesn't match "dex".
// Try it: https://regex101.com/?regex=%5E%5Cd%2B%24&testString=15
const NUMBER = /^\d+$/;
// Alternatives in an option: "dex|con", "str/dex". Doesn't match "dex".
// Try it: https://regex101.com/?regex=%5B%7C%2F%5D&flags=g&testString=dex%7Ccon%20str%2Fdex
const ALTERNATIVES = /[|/]/;
// A to hit written into "[[/attack +5]]" (a number or a value such as "@prof"). Doesn't match "thrown".
// Try it: https://regex101.com/?regex=%5B%5Cd%40%5D&testString=%2B5
const FIXED_TO_HIT = /[\d@]/;

/**
 * What a check or save enricher asks for: "ability=dex dc=15", or the same as plain words ("[[/save dex 15]]",
 * "[[/check strength athletics 15]]"), as Foundry reads both.
 */
function checkWords(
  plain: string[],
  values: Record<string, string>,
  context: Context,
): { ability: string; skill: string; dc: number | null } {
  const words = plain.map((p) => p.toLowerCase());
  const abilities = [
    ...(values.ability ?? '').toLowerCase().split(ALTERNATIVES),
    ...words.filter((w) => own(ABILITY_WORDS, w)),
  ].flatMap((w) => {
    const ability = own(ABILITY_WORDS, w);
    return ability ? [ability] : [];
  });
  const skills = [...(values.skill ?? '').toLowerCase().split(ALTERNATIVES), ...words].flatMap((w) => {
    const skill = own(SKILL_WORDS, w);
    return skill ? [skill] : [];
  });
  const typed = values.dc ?? plain.find((p) => NUMBER.test(p));
  const dc = typed === '@attributes.spell.dc' ? spellDc(context) : typed ? bonusOf(typed, context) || null : null;
  return { ability: abilityList([...new Set(abilities)]), skill: [...new Set(skills)].join(' or '), dc };
}

/** One enricher written out. Unknown ones keep their label, or their own words. */
function enrich(command: string, rest: string, label: string | undefined, item: Obj | null, context: Context): string {
  const { flags, values, plain } = optionsOf(rest);
  const extended = flags.has('extended') || values.format === 'long';
  switch (command.toLowerCase()) {
    case '/attack': {
      if (label) return label;
      const fixed = [values.formula ?? '', ...plain.filter((p) => p.toLowerCase() !== 'extended')].join('');
      if (FIXED_TO_HIT.test(fixed)) return signed(bonusOf(fixed, context));
      const target = targetOf(values, item, context, isAttack);
      return target ? attackText(target.item, target.activity, context, extended) : '';
    }
    case '/damage': {
      if (label) return label;
      // "[[/damage 1d6 fire & 1d4 cold]]": several damages in one.
      const several = rest.split('&').map((one) => {
        const parsed = optionsOf(one);
        return writtenDamage(parsed.plain, parsed.values, context);
      });
      if (several.every((one) => one !== null)) return several.join(' plus ');
      const target = targetOf(values, item, context, dealsDamage);
      const parts = target ? activityDamage(target.item, target.activity, context) : [];
      if (!parts.length) return label ?? '';
      const joined = parts.map(partText).join(' plus ');
      const hit = target?.activity.type === 'attack' ? '*Hit:* ' : '';
      return extended ? `${hit}${parts.map((part) => `${partText(part)} damage`).join(' plus ')}` : joined;
    }
    case '/heal':
    case '/healing': {
      if (label) return label;
      const target = targetOf(values, item, context, isHeal);
      const healing = target ? damagePart(target.activity.healing, context, 0) : null;
      const written = writtenDamage(plain, values, context);
      const what = flags.has('temp') ? 'Temporary Hit Points' : 'Hit Points';
      if (written) return `${written} ${what}`;
      return healing ? `${partText({ ...healing, type: '' })} ${what}` : (label ?? '');
    }
    case '/save': {
      if (label) return label;
      const written = checkWords(plain, values, context);
      const target = targetOf(values, item, context, isSave);
      const ability = written.ability || abilityList(obj(target?.activity.save).ability);
      const dc = written.dc ?? (target ? saveDc(target.activity, context) : null);
      if (extended) return `*${ability} Saving Throw:* ${dc ? `DC ${dc}` : ''}`.trim();
      return [dc ? `DC ${dc}` : '', ability].filter(Boolean).join(' ');
    }
    case '/check':
    case '/skill': {
      if (label) return label;
      const { ability, skill, dc } = checkWords(plain, values, context);
      const what = ability && skill ? `${ability} (${skill})` : ability || skill;
      return [dc ? `DC ${dc}` : '', what, extended ? 'check' : ''].filter(Boolean).join(' ');
    }
    case '/r':
    case '/roll':
    case '/gmr':
    case '/br':
    case '/sr':
      return (label ?? plain.join(' ')).replace(ROLL_LABEL, '').replace(ROLL_MODIFIER, '$1').trim();
    case '/award': {
      const match = AWARD.exec(plain.join(''));
      return match ? `${match[1]} ${(match[2] ?? '').toUpperCase()}` : plain.join(' ');
    }
    case '/item': {
      const ref = plain.join(' ');
      const found = ref.startsWith('.')
        ? context.items.find((i) => i._id === ref.slice(1))
        : context.items.find((i) => text(i.name).toLowerCase() === ref.toLowerCase());
      return label ?? (found ? text(found.name) : ref.startsWith('.') ? ref.slice(1) : ref);
    }
    case 'lookup':
      return lookup(plain, values, context) ?? label ?? '';
    default:
      return label ?? plain.join(' ');
  }
}

/** "[[lookup @name lowercase]]", an activity's own values ("@range.value activity=x"), and a few of the creature's. */
function lookup(plain: string[], values: Record<string, string>, context: Context): string | null {
  const path = plain[0] ?? '';
  const options = new Set(plain.slice(1).map((p) => p.toLowerCase()));
  const found = activityById(context, values.activity ?? '');
  const value = ((): string | null => {
    if (path === '@name') return context.name;
    if (path === '@attributes.spell.dc') return String(spellDc(context));
    const [group, key, field] = path.slice(1).split('.');
    if (group === 'abilities' && isAbility(key) && field === 'dc') {
      return String(SAVE_DC_BASE + context.proficiency + context.mods[key]);
    }
    if (path.startsWith('@skills.') && path.endsWith('.passive')) {
      return String(PASSIVE_BASE + (skillBonus(context, path.split('.')[1] ?? '') ?? 0));
    }
    if (!found) return null;
    const { activity } = found;
    if (path === '@save.dc.value') return String(saveDc(activity, context) ?? '');
    if (path === '@check.dc.value') return String(dcOf(obj(obj(activity.check).dc), context) ?? '');
    const affects = obj(obj(activity.target).affects);
    if (path === '@target.affects.type') return text(affects.type) || 'creature';
    if (path === '@target.affects.labels.statblock') {
      const count = num(Number(affects.count || NaN));
      const type = text(affects.type) || 'creature';
      return count && count > 1 ? `up to ${count} ${type}s` : `one ${type}`;
    }
    const walked = path
      .slice(1)
      .split('.')
      .reduce<unknown>((at, key) => (isObj(at) ? at[key] : undefined), activity);
    return typeof walked === 'string' || typeof walked === 'number' ? String(walked) : null;
  })();
  if (value === null) return null;
  if (options.has('lowercase')) return value.toLowerCase();
  if (options.has('capitalize')) return words(value);
  return value;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  hellip: '…',
  times: '×',
  minus: '−',
};
const HEX = 16;
const DECIMAL = 10;
const HEX_PREFIX = '#x';
/** The last code point there is; String.fromCodePoint throws past it. */
const MAX_CODE_POINT = 0x10ffff;

/** A character by its number, or null when there is none (a hostile "&#99999999;" would otherwise throw). */
function character(code: number): string | null {
  return Number.isInteger(code) && code >= 0 && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : null;
}

/** "&#8211;" -> "–"; unknown names and numbers stay as written. */
const decode = (value: string): string =>
  value.replace(ENTITY, (whole, name: string) => {
    const lower = name.toLowerCase();
    if (lower.startsWith(HEX_PREFIX)) return character(parseInt(lower.slice(HEX_PREFIX.length), HEX)) ?? whole;
    if (lower.startsWith('#')) return character(parseInt(lower.slice(1), DECIMAL)) ?? whole;
    return own(ENTITIES, lower) ?? whole;
  });

/**
 * A link without its own words names the document it points to: a spell the monster has (Foundry keeps where an
 * item came from), else the last part of the address.
 */
function linkedName(ref: string, context: Context): string {
  const found = context.items.find((item) => {
    const stats = obj(item._stats);
    const core = obj(obj(item.flags).core);
    return stats.compendiumSource === ref || core.sourceId === ref || `${text(item._id)}` === ref.split('.').pop();
  });
  return found ? text(found.name) : (ref.split('.').pop() ?? '');
}

/** A description (HTML with enrichers) as the plain text of a stat block, with *em* and **bold** kept. */
function describe(html: string, item: Obj | null, context: Context): string {
  const marked = html
    .replace(SPACE_BEFORE_CLOSE, '$2$1')
    .replace(BREAKS, '\n')
    .replace(LIST_ITEM, '\n- ')
    .replace(EMPHASIS, '*')
    .replace(STRONG, '**')
    .replace(TAG, '');
  return decode(marked)
    .replace(EMBED, '')
    .replace(DOC_LINK, (_, ref: string, label?: string) => label ?? linkedName(ref, context))
    .replace(
      REFERENCE,
      (_, key: string, label?: string) => label ?? words(key.replaceAll('-', ' ').replaceAll('_', ' ')),
    )
    .replace(ENRICHER, (_, command: string, rest: string, label?: string) =>
      enrich(command, rest, label, item, context),
    )
    .split('\n')
    .map((line) => line.replace(SPACES, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** A stat block line made from the activities when the description is empty: "Melee Attack Roll: +4 … Hit: 5 …". */
function fromActivities(item: Obj, context: Context): string {
  return activitiesOf(item)
    .map((activity) => {
      const damage = activityDamage(item, activity, context)
        .map((part) => `${partText(part)} damage`)
        .join(' plus ');
      if (activity.type === 'attack') {
        return `${attackText(item, activity, context, true)}.${damage ? ` *Hit:* ${damage}.` : ''}`;
      }
      if (activity.type === 'save') {
        const dc = saveDc(activity, context);
        const ability = abilityList(obj(activity.save).ability);
        return `*${ability} Saving Throw:* ${dc ? `DC ${dc}` : ''}.${damage ? ` *Failure:* ${damage}.` : ''}`;
      }
      return damage ? `${damage}.` : '';
    })
    .filter(Boolean)
    .join('\n');
}

/** "(Recharge 5–6)", "(3/Day)", "(Costs 2 Actions)": what the item's name carries on a stat block. */
function nameSuffix(item: Obj, kind: GroupKind, legendaryResistance: number): string {
  const system = obj(item.system);
  const uses = obj(system.uses);
  const recovery = list(uses.recovery).map(obj);
  const recharge = recovery.find((r) => r.period === 'recharge');
  const SIX = 6;
  if (recharge) {
    const from = num(Number(recharge.formula)) ?? SIX;
    return ` (Recharge ${from < SIX ? `${from}–${SIX}` : SIX})`;
  }
  const max = num(Number(uses.max || NaN));
  const daily = recovery.find((r) => r.period === 'day' || r.period === 'lr');
  if (max && daily) return ` (${max}/Day)`;
  const name = text(item.name);
  if (legendaryResistance && name.startsWith('Legendary Resistance') && !name.includes('/Day')) {
    return ` (${legendaryResistance}/Day)`;
  }
  const cost = num(obj(activitiesOf(item)[0]?.activation).value);
  if (kind === 'legendary' && cost && cost > 1) return ` (Costs ${cost} Actions)`;
  return '';
}

/** The box an item belongs in: by its first activity's activation (or an older item's own), else traits. */
function kindOf(item: Obj): GroupKind {
  const first = activitiesOf(item)[0];
  const activation = text(obj(first?.activation ?? obj(item.system).activation).type);
  return own(ACTIVATIONS, activation) ?? (item.type === 'weapon' ? 'actions' : 'traits');
}

/**
 * The armour class as dnd5e works it out. Older exports (dnd5e 4 and 5, and the system's own source files) name ONE
 * way in `ac.calc`; dnd5e 6 stores `ac.override` or a list of ways (`ac.calcs`, `ac.formulas`) and takes the
 * highest that fits (unarmoured ones only without armour), then adds the shield. Natural armour is the typed number,
 * plus a shield, as in dnd5e.
 */
function armourClass(system: Obj, context: Context, items: Obj[]): number | null {
  const ac = obj(obj(system.attributes).ac);
  const flat = num(ac.flat);
  const override = num(ac.override);
  const dex = context.mods.dex;
  const worn = items.filter((i) => i.type === 'equipment' && obj(i.system).equipped !== false);
  const armourKind = (i: Obj): string => text(obj(obj(i.system).type).value);
  const armourValue = (i: Obj): number => num(obj(obj(i.system).armor).value) ?? 0;
  const shieldItem = worn.find((i) => armourKind(i) === 'shield');
  const shield = shieldItem ? armourValue(shieldItem) : 0;
  const armour = worn.find((i) => ARMOUR_KINDS.has(armourKind(i))) ?? null;
  // Heavy armour takes no Dexterity at all (not even a minus); other armour up to its own cap, medium +2.
  const armourDex = (piece: Obj): number => {
    if (armourKind(piece) === 'heavy') return 0;
    const cap = num(obj(obj(piece.system).armor).dex) ?? (armourKind(piece) === 'medium' ? MEDIUM_DEX_CAP : Infinity);
    return Math.min(dex, cap);
  };
  const ways: Record<string, { value: () => number | null; armoured?: boolean; shielded?: boolean }> = {
    natural: { value: () => flat },
    armored: { value: () => (armour ? armourValue(armour) + armourDex(armour) : null), armoured: true },
    unarmored: { value: () => UNARMORED + dex, armoured: false },
    mage: { value: () => MAGE_ARMOR + dex, armoured: false },
    draconic: { value: () => MAGE_ARMOR + dex, armoured: false },
    unarmoredMonk: { value: () => UNARMORED + dex + context.mods.wis, armoured: false, shielded: false },
    unarmoredBarb: { value: () => UNARMORED + dex + context.mods.con, armoured: false },
    unarmoredBard: { value: () => UNARMORED + dex + context.mods.cha, armoured: false, shielded: false },
  };
  const fits = (way: string): boolean => {
    const rule = own(ways, way);
    if (!rule) return false;
    if (rule.armoured !== undefined && rule.armoured !== (armour !== null)) return false;
    return !(rule.shielded === false && shieldItem);
  };
  const calc = text(ac.calc);
  const calcs = Array.isArray(ac.calcs) ? list(ac.calcs).map(text) : [...DEFAULT_CALCS];
  const plain = calc === 'default' || (!calc && calcs.every((way) => DEFAULT_CALCS.includes(way)));
  // No armour, the plain ways and a typed number: the number. dnd5e itself ignores it then, but its own monsters
  // keep their stat block's AC there and reach it through an effect (Mage Armor), which isn't applied here.
  if (plain && !armour && flat !== null && override === null) return flat;
  if (calc === 'flat') return flat;
  if (calc) {
    // The older single way; "default" is worn armour, or none.
    if (calc === 'custom') return bonusOf(ac.formula, context) || flat;
    const way = calc !== 'default' ? calc : armour ? 'armored' : 'unarmored';
    const base = own(ways, way)?.value() ?? null;
    return base === null ? flat : base + (own(ways, way)?.shielded === false ? 0 : shield);
  }
  if (override !== null) return override;
  const custom = list(ac.formulas).map((f) => bonusOf(obj(f).formula, context) || null);
  const best = Math.max(
    -Infinity,
    ...calcs.filter(fits).map((way) => own(ways, way)?.value() ?? -Infinity),
    ...custom.map((value) => value ?? -Infinity),
  );
  return Number.isFinite(best) ? best + shield : flat;
}

/** "40 ft, Climb 40 ft, Fly 80 ft (hover)". dnd5e 6 keeps the speeds in `movement.speeds`, older ones beside. */
function speedOf(system: Obj): string {
  const movement = obj(obj(system.attributes).movement);
  const speeds = { ...movement, ...obj(movement.speeds) };
  const units = text(movement.units) || 'ft';
  return MOVES.flatMap((move) => {
    const value = num(Number(speeds[move] || NaN));
    if (!value) return [];
    const hover = move === 'fly' && movement.hover === true ? ' (hover)' : '';
    return [`${move === 'walk' ? '' : `${words(move)} `}${value} ${units}${hover}`];
  }).join(', ');
}

/** The traits' values and custom words: "Fire, Cold". */
function traitWords(value: unknown): string {
  const trait = obj(value);
  const listed = list(trait.value).map((v) => words(text(v)));
  const custom = text(trait.custom)
    .split(';')
    .map((c) => c.trim());
  return [...listed, ...custom].filter(Boolean).join(', ');
}

/**
 * A skill's bonus: its ability's modifier plus proficiency (doubled with expertise). Without proficiency, the
 * modifier alone, or null when only proficient skills are asked for (the Skills line).
 */
function skillBonus(context: Context, key: string, proficientOnly = false): number | null {
  const skill = obj(obj(context.system.skills)[key]);
  const rank = num(skill.value) ?? 0;
  const ability = isAbility(skill.ability) ? skill.ability : null;
  if (!ability || (proficientOnly && rank <= 0)) return null;
  return context.mods[ability] + Math.floor(context.proficiency * rank);
}

/** The muted lines under a stat block: skills, senses, languages. */
function notesOf(context: Context): string[] {
  const system = context.system;
  const skillBonusOf = (key: string): number | null => skillBonus(context, key, true);
  const skillLine = Object.keys(SKILLS)
    .flatMap((key) => {
      const bonus = skillBonusOf(key);
      return bonus === null ? [] : [`${SKILLS[key]} ${signed(bonus)}`];
    })
    .sort((a, b) => a.localeCompare(b))
    .join(', ');
  const senses = obj(obj(system.attributes).senses);
  const ranges = { ...senses, ...obj(senses.ranges) };
  const units = text(senses.units) || 'ft';
  const perception = skillBonus(context, 'prc') ?? context.mods.wis;
  const senseLine = [
    ...SENSES.flatMap((sense) => {
      const range = num(Number(ranges[sense] || NaN));
      return range ? [`${words(sense)} ${range} ${units}`] : [];
    }),
    ...(text(senses.special) ? [text(senses.special)] : []),
    `Passive Perception ${PASSIVE_BASE + perception}`,
  ].join('; ');
  const languages = obj(obj(system.traits).languages);
  const telepathy = num(obj(obj(languages.communication).telepathy).value);
  const languageLine = [traitWords(languages), telepathy ? `Telepathy ${telepathy} ${units}` : '']
    .filter(Boolean)
    .join(', ');
  return [
    skillLine ? `Skills ${skillLine}` : '',
    `Senses ${senseLine}`,
    languageLine ? `Languages ${languageLine}` : '',
  ].filter(Boolean);
}

/** "Small Fey (Goblinoid)", "Medium Swarm of Tiny Beasts". */
function kindText(system: Obj): string {
  const details = obj(system.details);
  const type = obj(details.type);
  const size = own(SIZES, text(obj(system.traits).size)) ?? '';
  const name = type.value === 'custom' ? text(type.custom) : words(text(type.value));
  const swarm = own(SIZES, text(type.swarm));
  const subtype = text(type.subtype);
  const what = swarm ? `Swarm of ${swarm} ${name}s` : name;
  return [size, what].filter(Boolean).join(' ') + (subtype ? ` (${subtype})` : '');
}

/** One own monster from a Foundry actor, or null when it isn't one (no name, not an NPC). */
export function fromFoundry(value: unknown, id: string): Monster | null {
  if (!isObj(value) || value.type !== 'npc' || !isObj(value.system)) return null;
  const name = text(value.name).trim();
  if (!name) return null;
  const system = value.system;
  const abilities = obj(system.abilities);
  const scores = ABILITIES.map((ability) => num(obj(abilities[ability]).value));
  const mods = Object.fromEntries(ABILITIES.map((ability, i) => [ability, modifier(scores[i] ?? UNARMORED)])) as Record<
    Ability,
    number
  >;
  const details = obj(system.details);
  const cr = num(details.cr);
  const attributes = obj(system.attributes);
  const spellcasting = text(attributes.spellcasting);
  const items = list(value.items).filter(isObj);
  const context: Context = {
    name: name.toLowerCase(),
    proficiency: proficiencyOf(cr),
    mods,
    spellAbility: isAbility(spellcasting) ? spellcasting : null,
    items,
    system,
  };
  const saves = ABILITIES.map((ability) => {
    const entry = obj(abilities[ability]);
    const rank = num(entry.proficient) ?? 0;
    // dnd5e 6 keeps a save's own bonus in save.roll.bonus, older ones in bonuses.save.
    const bonus = text(obj(obj(entry.save).roll).bonus) || text(obj(entry.bonuses).save);
    return rank > 0 ? mods[ability] + Math.floor(context.proficiency * rank) + bonusOf(bonus, context) : null;
  });
  const init = obj(attributes.init);
  const initAbility = isAbility(init.ability) ? init.ability : 'dex';
  // The 2024 monsters' "@prof * 2": in init.roll.bonus from dnd5e 6 on, in init.bonus before.
  const initiative = mods[initAbility] + bonusOf(text(obj(init.roll).bonus) || init.bonus, context);
  const hp = obj(attributes.hp);
  const traits = obj(system.traits);
  const defences = Object.fromEntries(
    (
      [
        ['resist', traitWords(traits.dr)],
        ['immune', traitWords(traits.di)],
        ['vulnerable', traitWords(traits.dv)],
        ['never', traitWords(traits.ci).toLowerCase()],
      ] as [Defence, string][]
    ).filter(([, words]) => words),
  );
  const legendary = num(obj(obj(system.resources).legact).max) ?? 0;
  const resistance = num(obj(obj(system.resources).legres).max) ?? 0;
  // Foundry's own order (its sort numbers), with Multiattack first in its box as a stat block puts it.
  const order = (item: Obj): number => (text(item.name).startsWith('Multiattack') ? -Infinity : (num(item.sort) ?? 0));
  const entries = items
    .filter((item) => item.type === 'weapon' || item.type === 'feat')
    .sort((a, b) => order(a) - order(b))
    .map((item) => {
      const kind = kindOf(item);
      const description = text(obj(obj(item.system).description).value);
      const written = description.trim() ? describe(description, item, context) : fromActivities(item, context);
      const entry: Entry = { name: `${text(item.name)}${nameSuffix(item, kind, resistance)}`, text: written };
      return { kind, entry };
    });
  const groups = (['traits', 'actions', 'bonus', 'reactions', 'legendary', 'lair'] as GroupKind[]).flatMap(
    (kind): Group[] => {
      const inBox = entries.filter((e) => e.kind === kind).map((e) => e.entry);
      if (!inBox.length) return [];
      return [{ kind, ...(kind === 'legendary' && legendary ? { uses: legendary } : {}), entries: inBox }];
    },
  );
  return {
    id,
    source: 'own',
    name,
    kind: kindText(system),
    cr: crText(cr),
    ac: armourClass(system, context, items),
    hp: num(hp.max) ?? num(hp.value),
    hpDice: text(hp.formula).replace(FORMULA_SPACES, ''),
    speed: speedOf(system),
    initiative: initiative === mods.dex ? null : initiative,
    scores,
    saves,
    defences,
    notes: notesOf(context),
    groups,
  };
}

/**
 * Reads a file from Foundry: one actor ("Export Data") or a list of them. The monster's id comes from Foundry's
 * own, so bringing the same actor in again replaces it instead of adding a copy.
 */
export function readFoundry(source: string): FoundryLoaded | FoundryProblem {
  const parsed = ((): unknown => {
    try {
      return JSON.parse(source) as unknown;
    } catch {
      return undefined;
    }
  })();
  if (parsed === undefined) return 'notJson';
  // A list is cut like the campaign file's lists, so a huge file can't keep the page busy for minutes.
  const actors = Array.isArray(parsed) ? list(parsed) : [parsed];
  if (!actors.some((actor) => isObj(actor) && isObj(actor.system))) return 'notFoundry';
  const monsters = actors.flatMap((actor) => {
    const foundryId = isObj(actor) ? text(actor._id) : '';
    // Without Foundry's id, a new one each time: two such files brought in together mustn't replace each other.
    const monster = fromFoundry(actor, `own:foundry-${foundryId || crypto.randomUUID()}`);
    return monster ? [monster] : [];
  });
  return { monsters, skipped: actors.length - monsters.length };
}
