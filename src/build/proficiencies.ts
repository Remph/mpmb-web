// The Build screen's "Skills & languages" step and the play view's proficiencies, read from MPMB's
// own fields. MPMB says in a tooltip what each class, species or background gives ("Paladin: Choose 2:
// Athletics, Insight, …"), keeps languages and tools in eight rows each with the source in their tooltip,
// and the armour and weapon training in check boxes. The player's changes go into the same fields.
import { counted, fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import { ABILITIES, OPTIONAL_ABILITY, SKILLS, isOn, isShown, valueOf } from '../play/read.ts';
import type { AbilityKey, SkillKey } from '../play/read.ts';
import type { FieldViews } from '../worker/views.ts';

/**
 * The skills by their English name, as MPMB writes them in its texts. MPMB's words, so they don't come from the app's
 * English texts, which a German player never loads (proficiencies.test.ts checks the two agree).
 */
export const MPMB_SKILL_NAMES: Record<SkillKey, string> = {
  Acr: 'Acrobatics',
  Ani: 'Animal Handling',
  Arc: 'Arcana',
  Ath: 'Athletics',
  Dec: 'Deception',
  His: 'History',
  Ins: 'Insight',
  Inti: 'Intimidation',
  Inv: 'Investigation',
  Med: 'Medicine',
  Nat: 'Nature',
  Perc: 'Perception',
  Perf: 'Performance',
  Pers: 'Persuasion',
  Rel: 'Religion',
  Sle: 'Sleight of Hand',
  Ste: 'Stealth',
  Sur: 'Survival',
};
const SKILL_NAMES: [SkillKey, string][] = SKILLS.map(([key]) => [key, MPMB_SKILL_NAMES[key]]);

/** MPMB writes some names in mathematical bold letters ("𝐏𝐚𝐥𝐚𝐝𝐢𝐧"); NFKC makes them plain letters. */
const plain = (text: string): string => text.normalize('NFKC');

/** How MPMB spells small counts out ("Choose two"): a word's place in the list plus one is its number. */
const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six'];
const countOf = (word: string | undefined): number => {
  const spelled = NUMBER_WORDS.indexOf(word?.toLowerCase() ?? '');
  return spelled >= 0 ? spelled + 1 : Number(word) || 1;
};

/** What one class, species, background or feat gives, as MPMB describes it. */
export interface SkillSource {
  /** "Paladin", "Acolyte (background)". */
  source: string;
  /** MPMB's text: "Choose 2: Athletics, Insight, …" or "Insight and Religion." */
  text: string;
  /** How many the player picks; 0 for skills that come as they are. */
  choose: number;
  /** The skills it names (for a choice: those to pick from; every skill when it says "any"). */
  skills: SkillKey[];
}

// A choice: "Choose 2: …", "choose any 3 skills", "Choose one of …". Try it:
// https://regex101.com/?regex=%5Cbchoose%5Cs%2B(%3Fany%5Cs%2B)%3F(%5Cd%2B%7Cone%7Ctwo%7Cthree%7Cfour%7Cfive%7Csix)%3F&flags=i&testString=Choose%202%3A%20Athletics
const CHOOSE = /\bchoose\s+(?:any\s+)?(\d+|one|two|three|four|five|six)?/i;
// One entry of MPMB's tooltip list: " • Paladin: Choose 2: Athletics, …". Try it:
// https://regex101.com/?regex=%5E%5Cs*%E2%80%A2%5Cs*(.*)%24&testString=%20%E2%80%A2%20Paladin%3A%20Choose%202%3A%20Athletics
const ENTRY = /^\s*•\s*(.*)$/;
// MPMB's bold letters (Mathematical Alphanumeric Symbols), which it writes the source in: "𝐖" matches, "W"
// doesn't. Try it: https://regex101.com/?regex=%5B%5Cu%7B1D400%7D-%5Cu%7B1D7FF%7D%5D&flags=u&testString=%F0%9D%90%96izard
const BOLD = /[\u{1D400}-\u{1D7FF}]/u;
// Texts about expertise ("I gain Expertise in one skill: Arcana, …") give no proficiency to pick; "Expertises"
// doesn't occur. Try it: https://regex101.com/?regex=%5Cbexpertise%5Cb&flags=i&testString=I%20gain%20Expertise%20in%20one%20skill
const EXPERTISE = /\bexpertise\b/i;

/**
 * Splits one entry into its source and text. The source may hold a colon itself ("𝐖𝐢𝐳𝐚𝐫𝐝: 𝐒𝐜𝐡𝐨𝐥𝐚𝐫: I gain
 * Expertise …"), so it ends at the first colon after its last bold letter; without bold letters (an
 * add-on script's own text) at the first colon.
 */
function splitEntry(entry: string): { source: string; text: string } | null {
  const chars = [...entry];
  const lastBold = chars.findLastIndex((c) => BOLD.test(c));
  const colon = chars.indexOf(':', lastBold + 1);
  if (colon < 0) return null;
  return { source: plain(chars.slice(0, colon).join('')).trim(), text: plain(chars.slice(colon + 1).join('')).trim() };
}

/** The skills a text names, in the sheet's order. */
function skillsIn(text: string): SkillKey[] {
  // The whole name as a word: "Insight" is in "Insight and Religion", not in "Insightful". Try it:
  // https://regex101.com/?regex=%5CbInsight%5Cb&flags=i&testString=Insight%20and%20Religion%2C%20Insightful
  return SKILL_NAMES.filter(([, name]) => new RegExp(`\\b${name}\\b`, 'i').test(text)).map(([key]) => key);
}

/**
 * MPMB's note on where skills come from, which it puts in every skill box's tooltip (setSkillTooltips):
 * "Skill proficiencies gained from:\n • Acolyte (background): Insight and Religion.\n • Paladin: Choose 2: …".
 */
export function readSkillSources(fields: FieldViews): SkillSource[] {
  const tooltip = fields['Acr Prof']?.userName ?? '';
  return (
    tooltip
      // One entry per line: Acrobat's "\r", or "\n" from a script. Try it:
      // https://regex101.com/?regex=%5Cr%5Cn%3F%7C%5Cn&testString=a%0Ab
      .split(/\r\n?|\n/)
      .map((line) => ENTRY.exec(line))
      .map((m) => (m ? splitEntry(m[1] ?? '') : null))
      .filter((entry) => entry !== null)
      .map(({ source, text }) => {
        // Expertise is shown with the rest but is no proficiency: it neither gives nor offers skills.
        if (EXPERTISE.test(text)) return { source, text, choose: 0, skills: [] };
        const choice = CHOOSE.exec(text);
        const named = skillsIn(text);
        return {
          source,
          text,
          choose: choice ? countOf(choice[1]) : 0,
          // "Choose any 3 skills" names none: then every skill may be picked.
          skills: choice && named.length === 0 ? SKILLS.map(([key]) => key) : named,
        };
      })
  );
}

/** A saving throw's proficiency box and what MPMB says gives it. */
export interface SaveProficiency {
  key: AbilityKey;
  /** The box "Str ST Prof", which a tap toggles. */
  field: string;
  on: boolean;
  /** "Wizard", "Resilient (feat)"; empty for a box ticked by hand. */
  sources: string[];
}

/**
 * The six saving throw boxes, and Honor or Sanity's while the sheet shows it (as the play view does). MPMB ticks a box from the first class and feats (SetProf "save") and writes the
 * sources into its tooltip: "Wisdom saving throws proficiency was gained from:\n • Wizard". The box has no
 * script of its own, so a tap by hand changes only the box: MPMB keeps no source for it, and the tooltip of a
 * box ticked off by hand still names the class (it stays off until that source is applied again).
 */
export function readSaveProficiencies(fields: FieldViews): SaveProficiency[] {
  const keys: AbilityKey[] = [...ABILITIES];
  if (isShown(fields, OPTIONAL_ABILITY)) keys.push(OPTIONAL_ABILITY);
  return keys.map((key) => {
    const field = `${key} ST Prof`;
    const sources = (fields[field]?.userName ?? '')
      .split(/\r\n?|\n/)
      .map((line) => ENTRY.exec(line)?.[1])
      .filter((source) => source !== undefined)
      .map((source) => plain(source).trim())
      .filter(Boolean);
    return { key, field, on: isOn(fields, field), sources };
  });
}

/**
 * The words of MPMB's skill texts besides the skill names: "Choose any 2 skills from:", "and", "or", commas.
 * Matches each of them in "Choose 2: Athletics, Insight, or Religion."; leaves "if already proficient".
 * Try it: https://regex101.com/?regex=%5Cbchoose%5Cb%7C%5Cbany%5Cb%7C%5Cbskills%3F%5Cb%7C%5Cbfrom%5Cb%7C%5Cband%5Cb%7C%5Cbor%5Cb%7C%5Cb(%5Cd%2B%7Cone%7Ctwo%7Cthree%7Cfour%7Cfive%7Csix)%5Cb%7C%5B%3A%2C.%3B%5D&flags=gi&testString=Choose+2%3A+Athletics%2C+Insight%2C+or+Religion.%0Aif+already+proficient
 */
const FILLER = /\bchoose\b|\bany\b|\bskills?\b|\bfrom\b|\band\b|\bor\b|\b(\d+|one|two|three|four|five|six)\b|[:,.;]/gi;

/**
 * A source's skill text in the player's language, built from the app's own skill names, so a German player
 * finds "Motiv erkennen" among the buttons below instead of MPMB's "Insight".
 * English keeps MPMB's text. `rest` is MPMB's text when it says more than which skills (a condition, say),
 * to show after the line; a text without skills (expertise) stays MPMB's.
 */
export function skillText(source: SkillSource, t: Texts): { text: string; rest: string | null } {
  if (t.locale === 'en' || source.skills.length === 0) return { text: source.text, rest: null };
  const names = source.skills.map((key) => t[`skill${key}`]);
  const named = SKILL_NAMES.some(([, name]) => new RegExp(`\\b${name}\\b`, 'i').test(source.text));
  const text =
    source.choose > 0 && !named
      ? counted(t.skillsChooseAnyOne, t.skillsChooseAny, source.choose)
      : source.choose > 0
        ? fill(t.skillsChooseOf, {
            n: source.choose,
            skills: new Intl.ListFormat(t.locale, { type: 'disjunction' }).format(names),
          })
        : new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(names);
  const leftover = SKILL_NAMES.reduce(
    (rest, [, name]) => rest.replace(new RegExp(`\\b${name}\\b`, 'gi'), ''),
    source.text,
  ).replace(FILLER, '');
  return { text, rest: /\p{L}/u.test(leftover) ? source.text : null };
}

/** A choice of skills (from a class, say) and how many of them the player has ticked. */
export interface SkillChoice extends SkillSource {
  chosen: number;
  /** The ticked skills counted for this choice. */
  picked: SkillKey[];
}

/**
 * How many skills of each choice are ticked. A skill that another source gives as it is ("Acolyte:
 * Insight and Religion") doesn't count for the choice, so the paladin above has 0 of 2 with only the
 * background's two ticked, as the 2024 rules have the player pick a different skill then. Each ticked
 * skill counts for one choice only, the narrowest first: with a paladin's "Choose 2: Athletics, …" and a
 * feat's "Choose any three", Athletics fills the paladin's choice, not both.
 */
export function skillChoices(fields: FieldViews, sources: SkillSource[]): SkillChoice[] {
  const given = new Set(sources.filter((s) => s.choose === 0).flatMap((s) => s.skills));
  const free = new Set(SKILLS.map(([key]) => key).filter((key) => isOn(fields, `${key} Prof`) && !given.has(key)));
  // The narrowest choice takes its skills first; toSorted is stable, so equal lists go in the sheet's order.
  const picks = new Map<SkillSource, SkillKey[]>();
  sources
    .filter((s) => s.choose > 0)
    .toSorted((a, b) => a.skills.length - b.skills.length)
    .forEach((s) => {
      const picked = s.skills.filter((key) => free.has(key)).slice(0, s.choose);
      picked.forEach((key) => free.delete(key));
      picks.set(s, picked);
    });
  return sources
    .filter((s) => s.choose > 0)
    .map((s) => {
      const picked = picks.get(s) ?? [];
      return { ...s, chosen: picked.length, picked };
    });
}

/** Language and tool choices still holding MPMB's stand-in name ("from Rogue"): picks still to make. */
export const openLangToolPicks = (fields: FieldViews): number =>
  [...readLangTools(fields, 'Language'), ...readLangTools(fields, 'Tool')].filter((row) => row.open).length;

/** Skill picks still open over all choices: the Build screen's badge. */
export const openSkillPicks = (choices: SkillChoice[]): number =>
  choices.reduce((sum, c) => sum + Math.max(0, c.choose - c.chosen), 0);

/** MPMB has eight rows each for languages and tools (FieldNumbers.langstools). */
const LANG_TOOL_ROWS = 8;
export type LangToolKind = 'Language' | 'Tool';

/** One language or tool row. */
export interface LangTool {
  /** "Language 2" */
  field: string;
  name: string;
  /** Where MPMB says it comes from ("Silver Dragonborn"); empty for one the player typed in. */
  sources: string[];
  /** A pick MPMB asked the player for (a species' "one language of your choice"): it may be changed. */
  choice: boolean;
  /**
   * A choice still holding MPMB's stand-in name ("from Rogue", "from Halfling (1/2)", "A Gaming Set"): the
   * player answered MPMB's question with OK, which keeps the name it suggested as a reminder, in Acrobat too
   * (AskUserOptions' commit). Not a language, so the step counts it as still open.
   */
  open: boolean;
}

/**
 * Whether a choice row still has MPMB's suggested name. MPMB tags the row "<source>_#_<what>_#_<n>-<i>" (SetProf)
 * and suggests "<what>", or "<what> (i/n)" when the source gives more than one.
 */
export function stillMpmbName(name: string, submitName: string): boolean {
  const [, what, count] = submitName.split('_#_');
  if (!what) return false;
  // "2-1": two to choose, this is the first. Try it: https://regex101.com/?regex=%5E(%5Cd%2B)-(%5Cd%2B)%24&testString=2-1
  const [, n, i] = /^(\d+)-(\d+)$/.exec(count ?? '') ?? [];
  return name === what || (n !== undefined && name === `${what} (${i}/${n})`);
}

// MPMB's tooltip of a row: "\"Common\" language proficiency was gained from:\n • Silver Dragonborn".
// Try it: https://regex101.com/?regex=%5E%5Cs*%E2%80%A2%5Cs*(.%2B)%24&flags=gm&testString=x%0A%20%E2%80%A2%20Silver%20Dragonborn
const SOURCE_LINE = /^\s*•\s*(.+)$/gm;

/** The filled language or tool rows, in the sheet's order. */
export function readLangTools(fields: FieldViews, kind: LangToolKind): LangTool[] {
  return Array.from({ length: LANG_TOOL_ROWS }, (_, i) => `${kind} ${i + 1}`)
    .map((field) => {
      const tooltip = plain(fields[field]?.userName ?? '');
      return {
        field,
        name: valueOf(fields, field),
        sources: [...tooltip.matchAll(SOURCE_LINE)].map((m) => (m[1] ?? '').trim()),
        // MPMB names a choice "<source>_#_<what>_#_<n>-<i>" in the row's submitName (SetProf): a species'
        // "from Silver Dragonborn" language, but also a background's "A Gaming Set" the player picks one of.
        choice: (fields[field]?.submitName ?? '').includes('_#_'),
        open: stillMpmbName(valueOf(fields, field), fields[field]?.submitName ?? ''),
      };
    })
    .filter((row) => row.name !== '');
}

/**
 * The first empty row, where a new language or tool goes; null when all eight are full. A choice slot the
 * player emptied keeps MPMB's tag (the app can only change a field's value), so it is taken last: a
 * language typed into it would show as the species' choice, and MPMB clears that row again when the
 * species goes.
 */
export function freeLangToolRow(fields: FieldViews, kind: LangToolKind): string | null {
  const empty = Array.from({ length: LANG_TOOL_ROWS }, (_, i) => `${kind} ${i + 1}`).filter(
    (field) => valueOf(fields, field) === '',
  );
  const tagged = (field: string): boolean => (fields[field]?.submitName ?? '').includes('_#_');
  return empty.filter((field) => !tagged(field))[0] ?? empty[0] ?? null;
}

/**
 * The 2024 rules' languages (SRD 5.2.1): MPMB writes them in English on the sheet, so they are offered
 * in English in both languages of the app.
 */
export const STANDARD_LANGUAGES = [
  'Common',
  'Common Sign Language',
  'Draconic',
  'Dwarvish',
  'Elvish',
  'Giant',
  'Gnomish',
  'Goblin',
  'Halfling',
  'Orc',
];
export const RARE_LANGUAGES = [
  'Abyssal',
  'Celestial',
  'Deep Speech',
  'Druidic',
  'Infernal',
  'Primordial',
  'Sylvan',
  "Thieves' Cant",
  'Undercommon',
];

/** The armour and weapon training check boxes, as MPMB names them. */
export const TRAINING = {
  armour: [
    ['Proficiency Armor Light', 'light'],
    ['Proficiency Armor Medium', 'medium'],
    ['Proficiency Armor Heavy', 'heavy'],
    ['Proficiency Shields', 'shields'],
  ],
  weapons: [
    ['Proficiency Weapon Simple', 'simple'],
    ['Proficiency Weapon Martial', 'martial'],
  ],
} as const;
export type TrainingKey = (typeof TRAINING.armour)[number][1] | (typeof TRAINING.weapons)[number][1];
export const OTHER_WEAPONS = 'Proficiency Weapon Other Description';
export const OTHER_ARMOUR = 'Proficiency Armor Other Description';

/** Everything the character is trained in, for the play view's Features tab. */
export interface Proficiencies {
  armour: TrainingKey[];
  weapons: TrainingKey[];
  /** The "other" weapons and armour MPMB writes as text ("Hand crossbows, longswords"). */
  otherWeapons: string;
  otherArmour: string;
  tools: string[];
  languages: string[];
  /** What didn't fit the rows: MPMB's "MoreProficiencies" field ("Orc (language); …"). */
  more: string;
}

export function readProficiencies(fields: FieldViews): Proficiencies {
  const ticked = (list: readonly (readonly [string, TrainingKey])[]): TrainingKey[] =>
    list.filter(([field]) => isOn(fields, field)).map(([, key]) => key);
  return {
    armour: ticked(TRAINING.armour),
    weapons: ticked(TRAINING.weapons),
    otherWeapons: valueOf(fields, OTHER_WEAPONS),
    otherArmour: valueOf(fields, OTHER_ARMOUR),
    // A choice still under MPMB's stand-in name ("from Rogue") is no language yet; the Build step shows it as open.
    tools: readLangTools(fields, 'Tool')
      .filter((row) => !row.open)
      .map((row) => row.name),
    languages: readLangTools(fields, 'Language')
      .filter((row) => !row.open)
      .map((row) => row.name),
    more: valueOf(fields, 'MoreProficiencies'),
  };
}

/**
 * The entries of MPMB's "MoreProficiencies" text, one each: MPMB joins them with "; " (AddLangTool), and a
 * player typing in Acrobat may use line breaks instead.
 */
export const moreProficiencies = (p: Proficiencies): string[] =>
  p.more
    // Splits at ";" and at line breaks: "Orc (language); Smith's Tools (tool)" gives two entries,
    // "Thieves' Cant (language)" stays one. Try it:
    // https://regex101.com/?regex=%3B%7C%5Cr%7C%5Cn&testString=Orc%20(language)%3B%20Smith%27s%20Tools%20(tool)
    .split(/;|\r|\n/)
    .map((item) => item.trim())
    .filter(Boolean);

/** True when the play view has anything to show. */
export const hasProficiencies = (p: Proficiencies): boolean =>
  [p.armour, p.weapons, p.tools, p.languages].some((list) => list.length > 0) ||
  [p.otherWeapons, p.otherArmour, p.more].some(Boolean);
