// Reads the header of every stat block in the SRD 5.2.1 PDF (Wizards of the Coast, CC-BY-4.0): size, type and tags,
// speed, resistances, vulnerabilities, immunities, senses and the Legendary Action uses. Open5e's SRD 2024 data, which
// tools/open5e.ts converts, loses these: no vulnerability at all, no Bludgeoning, Piercing or Slashing resistance or
// immunity, many condition immunities, every tag ("(Goblinoid)", "(Devil)"), "Medium or Small", swarms, the
// lycanthropes' form speeds, what limits a sense ("unimpeded by magical Darkness") and the Legendary Action uses. The PDF is the SRD itself, so its header wins.
//
// The text comes from poppler's pdftotext, one column of one page at a time (`columnsText` below): the SRD sets its
// stat blocks in two columns, and pdftotext's own reading order mixes them.
import { execFileSync } from 'node:child_process';

/** What a stat block's header says, as written (feet with the app's "ft", no dot). */
export interface SrdHeader {
  name: string;
  /** "Medium or Small Humanoid (Wizard)": the line under the name, without the alignment. */
  kind: string;
  speed: string;
  resist: string;
  vulnerable: string;
  /** Damage immunities ("Poison"). */
  immune: string;
  /** Condition immunities ("Exhaustion, Poisoned"). */
  never: string;
  /** "Darkvision 120 ft (unimpeded by magical Darkness); Passive Perception 18". */
  senses: string;
  /** "Legendary Action Uses: 3 (4 in Lair)" gives 3. */
  legendaryUses: number | null;
}

/**
 * The line under a stat block's name: size, type, tags, then the alignment. Groups: kind, alignment.
 * Matches "Medium or Small Humanoid (Wizard), Neutral" and "Large Swarm of Tiny Beasts, Unaligned"; doesn't match
 * "Medium creatures" or "Large Beast" (no alignment).
 * Try it: https://regex101.com/?regex=%5E((%3F%3ATiny%7CSmall%7CMedium%7CLarge%7CHuge%7CGargantuan)%5Cb%5B%5E%2C%5D*)%2C%20(%5B%5E%2C%5D%2B)%24&testString=Medium%20or%20Small%20Humanoid%20(Wizard)%2C%20Neutral
 */
const KIND_LINE = /^((?:Tiny|Small|Medium|Large|Huge|Gargantuan)\b[^,]*), ([^,]+)$/;
/**
 * The armour class line that follows the kind in every stat block.
 * Matches "AC 17"; doesn't match "ACID" or "Armor Class 17".
 * Try it: https://regex101.com/?regex=%5EAC%20%5Cd&testString=AC%2017
 */
const AC_LINE = /^AC \d/;
/**
 * The header lines read here, which can run on over the next line. Groups: the label, the text.
 * Matches "Speed 30 ft., Climb 30 ft." and "Immunities Poison; Poisoned"; doesn't match "Speedy" or "Skills …".
 * Try it: https://regex101.com/?regex=%5E(Speed%7CResistances%7CVulnerabilities%7CImmunities%7CSenses)%20(.*)%24&testString=Immunities%20Poison%3B%20Poisoned
 */
const FIELD = /^(Speed|Resistances|Vulnerabilities|Immunities|Senses) (.*)$/;
/**
 * A line that starts the next part of the stat block, so a wrapped field ends before it (FIELD's lines too).
 * Matches "MOD SAVE", "Senses Darkvision 60 ft.", "Gear Wand", "CR 1/4 (XP 50)"; doesn't match "form only)".
 * Try it: https://regex101.com/?regex=%5E(%3F%3AMOD%20SAVE%7CInitiative%7CStr%7CSkills%7CGear%7CSenses%7CLanguages%7CCR%7CTraits%7CActions)%5Cb&testString=Senses%20Darkvision%2060%20ft.
 */
const NEXT_PART = /^(?:MOD SAVE|Initiative|Str|Skills|Gear|Senses|Languages|CR|Traits|Actions)\b/;
/**
 * The challenge rating line, the header's last: fields are read only above it.
 * Matches "CR 1/4 (XP 50; PB +2)"; doesn't match "Creatures".
 * Try it: https://regex101.com/?regex=%5ECR%20&testString=CR%201%2F4%20(XP%2050%3B%20PB%20%2B2)
 */
const CR_LINE = /^CR /;
/**
 * The Legendary Action uses before the box's actions. Group: the uses.
 * Matches "Legendary Action Uses: 3 (4 in Lair)" (3); doesn't match "Legendary Actions".
 * Try it: https://regex101.com/?regex=Legendary%20Action%20Uses%3A%20(%5Cd%2B)&testString=Legendary%20Action%20Uses%3A%203%20(4%20in%20Lair)
 */
const LEGENDARY_USES = /Legendary Action Uses: (\d+)/;
/** The damage types: an "Immunities" line without ";" lists damage when it starts with one, else conditions. */
const DAMAGE_TYPES = [
  'Acid',
  'Bludgeoning',
  'Cold',
  'Fire',
  'Force',
  'Lightning',
  'Necrotic',
  'Piercing',
  'Poison',
  'Psychic',
  'Radiant',
  'Slashing',
  'Thunder',
];
/**
 * "ft." as the SRD writes it; the app writes "ft" (src/dm/units.ts turns it into metres).
 * Matches "ft." in "30 ft., Climb"; doesn't match "ft" alone.
 * Try it: https://regex101.com/?regex=%5Cbft%5C.&flags=g&testString=30%20ft.%2C%20Climb%2030%20ft.
 */
const FT_DOT = /\bft\./g;
/**
 * A tab inside a line (pdftotext puts one after "AC 17").
 * Matches the tab in "AC 17\t"; doesn't match a space.
 * Try it: https://regex101.com/?regex=%5Ct&flags=g&testString=AC%2017%09
 */
const TAB = /\t/g;
/**
 * The typographic apostrophe of "Will-o’-Wisp"; Open5e's names use the plain one.
 * Matches "’"; doesn't match "'".
 * Try it: https://regex101.com/?regex=%E2%80%99&flags=g&testString=Will-o%E2%80%99-Wisp
 */
const CURLY_APOSTROPHE = /’/g;

/** A stat block's first line, and the line with its kind (after a blank line, sometimes). */
interface Start {
  at: number;
  kindAt: number;
}

/** Where stat blocks start: a name, maybe a blank line, the kind line, then the AC line. */
function blockStarts(lines: readonly string[]): Start[] {
  return lines.flatMap((line, at): Start[] => {
    if (!line) return [];
    const kindAt = lines[at + 1] === '' ? at + 1 + 1 : at + 1;
    return KIND_LINE.test(lines[kindAt] ?? '') && AC_LINE.test(lines[kindAt + 1] ?? '') ? [{ at, kindAt }] : [];
  });
}

/** One field's text, with the lines it runs on over (until a blank line or the next part). */
function fieldText(lines: readonly string[], at: number, first: string): string {
  const rest = lines.slice(at + 1);
  const ends = rest.findIndex((line) => !line || NEXT_PART.test(line) || FIELD.test(line));
  return [first, ...rest.slice(0, ends === -1 ? rest.length : ends)].join(' ');
}

/** "Poison; Exhaustion, Poisoned" into damage and conditions; one list alone is whichever it names. */
function splitImmunities(immunities: string): [string, string] {
  if (immunities.includes(';')) {
    const [damage = '', conditions = ''] = immunities.split(';').map((part) => part.trim());
    return [damage, conditions];
  }
  return DAMAGE_TYPES.some((type) => immunities.startsWith(type)) ? [immunities, ''] : ['', immunities];
}

/** The first of each header field in a block's lines, by label ("Speed", "Immunities"). */
function fieldsOf(lines: readonly string[], from: number, end: number): Record<string, string> {
  return lines.slice(from, end).reduce<Record<string, string>>((fields, line, i) => {
    const match = FIELD.exec(line);
    const label = match?.[1];
    return label && fields[label] === undefined
      ? { ...fields, [label]: fieldText(lines, from + i, match[2] ?? '') }
      : fields;
  }, {});
}

/** Every stat block header in the text, by name ("Will-o'-Wisp" with a plain apostrophe, as Open5e writes it). */
export function headersOf(text: string): Map<string, SrdHeader> {
  const lines = text.split('\n').map((line) => line.replace(TAB, ' ').trim());
  const starts = blockStarts(lines);
  return new Map(
    starts.map(({ at, kindAt }, i): [string, SrdHeader] => {
      const end = starts[i + 1]?.at ?? lines.length;
      const name = (lines[at] ?? '').replace(CURLY_APOSTROPHE, "'");
      const crAt = lines.slice(kindAt, end).findIndex((line) => CR_LINE.test(line));
      const fields = fieldsOf(lines, kindAt + 1, crAt === -1 ? end : kindAt + crAt);
      const [immune, never] = splitImmunities(fields['Immunities'] ?? '');
      const uses = LEGENDARY_USES.exec(lines.slice(kindAt, end).join(' '))?.[1];
      return [
        name,
        {
          name,
          kind: KIND_LINE.exec(lines[kindAt] ?? '')?.[1] ?? '',
          speed: (fields['Speed'] ?? '').replace(FT_DOT, 'ft'),
          resist: fields['Resistances'] ?? '',
          vulnerable: fields['Vulnerabilities'] ?? '',
          immune,
          never,
          senses: (fields['Senses'] ?? '').replace(FT_DOT, 'ft'),
          legendaryUses: uses ? Number(uses) : null,
        },
      ];
    }),
  );
}

/**
 * pdfinfo's page size. Groups: width, height.
 * Matches "Page size:       594 x 783 pts"; doesn't match "Pages: 364".
 * Try it: https://regex101.com/?regex=Page%20size%3A%5Cs%2B(%5B%5Cd.%5D%2B)%20x%20(%5B%5Cd.%5D%2B)&testString=Page%20size%3A%20594%20x%20783%20pts
 */
const PAGE_SIZE = /Page size:\s+([\d.]+) x ([\d.]+)/;
/**
 * pdfinfo's page count. Group: the count.
 * Matches "Pages:          364"; doesn't match "Page size: 594 x 783".
 * Try it: https://regex101.com/?regex=Pages%3A%5Cs%2B(%5Cd%2B)&testString=Pages%3A%20364
 */
const PAGES = /Pages:\s+(\d+)/;
/** Room for one column's text from pdftotext (a page holds a few kB). */
const MAX_BUFFER = 16_777_216;
const HALVES = 2;

/** The PDF's text one column at a time: each page's left half, then its right half (needs poppler's tools). */
export function columnsText(pdf: string): string {
  const info = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' });
  const [, width = '0', height = '0'] = PAGE_SIZE.exec(info) ?? [];
  const half = Math.floor(Number(width) / HALVES);
  const tall = `${Math.ceil(Number(height))}`;
  const column = (page: number, x: number): string =>
    execFileSync(
      'pdftotext',
      ['-f', `${page}`, '-l', `${page}`, '-x', `${x}`, '-y', '0', '-W', `${half}`, '-H', tall, pdf, '-'],
      { encoding: 'utf8', maxBuffer: MAX_BUFFER },
    );
  const pages = Array.from({ length: Number(PAGES.exec(info)?.[1] ?? 0) }, (_, i) => i + 1);
  return pages.flatMap((page) => [column(page, 0), column(page, half)]).join('\n');
}
