// Effects: a feature that works only while it is on (a stance, an aura, a song) and changes numbers the
// sheet shows. MPMB has no switch for these: its scripts add such bonuses for good or leave them to the
// player, and a feature that comes from no script at all (typed in by hand) has no rules in the sheet to
// read. So the player sets an effect up once (its AC bonus, the ability its weapon attacks use) and the
// switch writes those changes into MPMB's own fields, and takes them out again. The effects themselves
// live only in the app, next to the character (like the ult charges); the changes they made are ordinary
// sheet values, so a printed or filled PDF shows them while they are on.
import type { Step } from '../session.svelte.ts';
import type { FieldViews } from '../worker/views.ts';
import { damageBonusField, hitBonusField } from './attack-setup.ts';
import { edgeOf, markSteps } from './edge.ts';
import type { Edge } from './edge.ts';
import { ABILITIES, SKILLS, isOn, numberOf, readAttacks, valueOf } from './read.ts';
import type { SkillKey } from './read.ts';

export type EffectAbility = (typeof ABILITIES)[number];

/** A mark an effect sets and what it was before, so switching off puts that back if nobody changed it since. */
interface AppliedEdge {
  before: Edge;
  value: Edge;
}

interface AppliedSpeed {
  before: string;
  value: string;
}

/** What the switch changed, so switching off puts back exactly that and nothing the player changed since. */
export interface Applied {
  /** The AC field the bonus went into, its old value and description, and what the effect wrote there. */
  ac?: { field: AcField; before: string; beforeNote: string; value: string; note: string };
  /** The attack rows whose ability changed: the row, the weapon in it then, and the ability before. */
  attacks: { row: number; weapon: string; before: string }[];
  /** The weapon rows' blue to-hit and damage boxes the effect added its number to. */
  bonuses?: { row: number; weapon: string; kind: BonusKind; before: string; value: string }[];
  /** The Speed field before and as the effect wrote it, and the same for the encumbered speed. */
  speed?: AppliedSpeed;
  encumbered?: AppliedSpeed;
  /** The skill whose advantage box the effect ticked, and its mark before. */
  skill?: { key: SkillKey; before: Edge };
  /** The app's "attacks against you" mark. */
  against?: AppliedEdge;
  /** The PDF's mark for every attack roll ("Att Adv"/"Att Dis"). */
  attackEdge?: AppliedEdge;
}

type BonusKind = 'hit' | 'damage';

export interface Effect {
  id: string;
  name: string;
  /** The AC bonus: an ability's modifier, a number, or both ("Int+1"); none when both are empty. */
  acAbility: EffectAbility | '';
  acNumber: number;
  /** The ability weapon attacks use instead of Strength or Dexterity, if any. */
  weaponAbility: EffectAbility | '';
  /** Added to every weapon attack's to hit and damage (the PDF's blue boxes under each attack row). */
  hit: number;
  damage: number;
  /** Speed in steps of 5 ft (1.5 m on a metric sheet), so the effect means the same in either unit. */
  speed: number;
  /** A skill rolled with advantage while the effect is on. */
  skill: SkillKey | '';
  /** How enemies roll their attacks against the character, and how the character rolls weapon attacks. */
  against: Edge;
  attackEdge: Edge;
  /**
   * The window's unnamed quick change: on from the moment it is made, and gone from the list once it is
   * switched off. At most one at a time.
   */
  quick?: boolean;
  /** Set while the effect is on. */
  applied: Applied | null;
}

/** MPMB's two free AC fields ("AC Misc Mod 1" and "2", each with a description beside it). */
const AC_FIELDS = [1, 2] as const;
type AcField = (typeof AC_FIELDS)[number];
const isAcField = (n: unknown): n is AcField => AC_FIELDS.includes(n as AcField);
/** Long enough for any field value or weapon name the sheet keeps; a hand-edited backup can't bloat it. */
const MAX_TEXT = 200;
const MAX_ID = 60;
const acField = (n: number): string => `AC Misc Mod ${n}`;
const acNote = (n: number): string => `AC Misc Mod ${n} Description`;
/** The attack ability MPMB's "Mod" drop-down stores: "Int Mod" (shown as "Int"). */
const modValue = (ability: EffectAbility): string => `${ability} Mod`;
/** Weapon attacks: the rows that use Strength or Dexterity (spells and cantrips use other ones or none). */
const WEAPON_MODS = new Set(['Str Mod', 'Dex Mod']);

export const MAX_EFFECTS = 8;
export const MAX_NAME = 40;
export const MAX_AC_NUMBER = 10;
export const MAX_BONUS = 10;
/** 60 ft (18 m) either way: more than any spell or feature gives. */
export const MAX_SPEED_STEPS = 12;

/**
 * MPMB's two speed fields, by their key in `Applied`. A bonus MPMB adds itself counts for both, so an effect's does
 * too. An effect switched on by an older version of the app has no `encumbered`: that field stays as it is.
 */
const SPEED_FIELDS = [
  ['speed', 'Speed'],
  ['encumbered', 'Speed encumbered'],
] as const;

export const newEffect = (id: string, name = ''): Effect => ({
  id,
  name,
  acAbility: '',
  acNumber: 0,
  weaponAbility: '',
  hit: 0,
  damage: 0,
  speed: 0,
  skill: '',
  against: '',
  attackEdge: '',
  applied: null,
});

/** How many of the "More changes" parts the effect sets (the fold's summary counts them). */
export const moreChanges = (effect: Effect): number =>
  [effect.hit, effect.damage, effect.speed, effect.skill, effect.against, effect.attackEdge].filter(Boolean).length;

export const effectOn = (effect: Effect): boolean => effect.applied !== null;

/**
 * The AC bonus as MPMB's AC fields take it: "Int", "2", "Int+1", "Int-1"; empty for none. MPMB works out
 * the ability part itself, so the AC follows a new Intelligence score while the effect is on.
 */
export function acText(effect: Pick<Effect, 'acAbility' | 'acNumber'>): string {
  const { acAbility: ability, acNumber: n } = effect;
  if (!ability) return n ? String(n) : '';
  if (!n) return ability;
  return n > 0 ? `${ability}+${n}` : `${ability}${n}`;
}

const isAbility = (value: unknown): value is EffectAbility => ABILITIES.includes(value as EffectAbility);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const text = (value: unknown, max = MAX_TEXT): string => (typeof value === 'string' ? value.slice(0, max) : '');
const isSkill = (value: unknown): value is SkillKey => SKILLS.some(([key]) => key === value);
const edge = (value: unknown): Edge => (value === 'adv' || value === 'dis' ? value : '');
/** A whole number within ±max; anything else (missing in an older backup, hand-edited) is 0. */
const bounded = (value: unknown, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-max, Math.min(max, Math.round(value))) : 0;

function readApplied(value: unknown): Applied | null {
  if (!isObject(value)) return null;
  const attacks = Array.isArray(value.attacks)
    ? value.attacks
        .filter(isObject)
        .flatMap((a) =>
          typeof a.row === 'number' && Number.isInteger(a.row)
            ? [{ row: a.row, weapon: text(a.weapon), before: text(a.before) }]
            : [],
        )
    : [];
  const applied: Applied = { attacks };
  const ac = value.ac;
  if (isObject(ac) && isAcField(ac.field))
    applied.ac = {
      field: ac.field,
      before: text(ac.before),
      beforeNote: text(ac.beforeNote),
      value: text(ac.value),
      note: text(ac.note),
    };
  if (Array.isArray(value.bonuses)) {
    applied.bonuses = value.bonuses
      .filter(isObject)
      .flatMap((b) =>
        typeof b.row === 'number' && Number.isInteger(b.row) && (b.kind === 'hit' || b.kind === 'damage')
          ? [{ row: b.row, weapon: text(b.weapon), kind: b.kind, before: text(b.before), value: text(b.value) }]
          : [],
      );
  }
  SPEED_FIELDS.forEach(([key]) => {
    const speed = value[key];
    if (isObject(speed)) applied[key] = { before: text(speed.before), value: text(speed.value) };
  });
  if (isObject(value.skill) && isSkill(value.skill.key))
    applied.skill = { key: value.skill.key, before: edge(value.skill.before) };
  const marks = ['against', 'attackEdge'] as const;
  marks.forEach((key) => {
    const mark = value[key];
    if (isObject(mark)) applied[key] = { before: edge(mark.before), value: edge(mark.value) };
  });
  return applied;
}

/** Whatever a stored or restored entry holds, made into valid effects (old or hand-edited backups). */
export function readEffects(value: unknown): Effect[] {
  if (!Array.isArray(value)) return [];
  // The ids key the card's switches: a repeated one (a copied entry in a hand-edited backup) would make
  // Svelte's keyed list fail, so a repeat gets a new id.
  const ids = new Set<string>();
  const free = (id: string, i: number): string => (ids.has(id) ? free(`${id}-${i}`, i) : id);
  const uniqueId = (wanted: string, i: number): string => {
    const id = free(wanted || `effect-${i}`, i);
    ids.add(id);
    return id;
  };
  const entries = value.filter(isObject);
  // The named effects up to the window's limit, and one quick change besides (a second one only a hand-edited
  // backup can hold). A quick change that is off has nothing left to do: it is gone, as after its last tap.
  const quick = entries.find((v) => v.quick === true && isObject(v.applied));
  const named = entries.filter((v) => v.quick !== true).slice(0, MAX_EFFECTS);
  return [...named, ...(quick ? [quick] : [])].map((v, i) => {
    const effect: Effect = {
      id: uniqueId(text(v.id, MAX_ID), i),
      name: text(v.name, MAX_NAME),
      acAbility: isAbility(v.acAbility) ? v.acAbility : '',
      acNumber: bounded(v.acNumber, MAX_AC_NUMBER),
      weaponAbility: isAbility(v.weaponAbility) ? v.weaponAbility : '',
      hit: bounded(v.hit, MAX_BONUS),
      damage: bounded(v.damage, MAX_BONUS),
      speed: bounded(v.speed, MAX_SPEED_STEPS),
      skill: isSkill(v.skill) ? v.skill : '',
      against: edge(v.against),
      attackEdge: edge(v.attackEdge),
      applied: readApplied(v.applied),
    };
    if (v === quick) effect.quick = true;
    return effect;
  });
}

/** The modifier of an ability as the sheet has it (0 when the field is empty). */
const modifier = (fields: FieldViews, ability: string): number => numberOf(fields, `${ability} Mod`) ?? 0;

/**
 * The attacks the switch would change: weapon rows on Str or Dex that the character is proficient with and
 * whose own modifier is not higher.
 */
export function weaponRows(fields: FieldViews, ability: EffectAbility | ''): { row: number; name: string }[] {
  if (!ability) return [];
  return readAttacks(fields).flatMap(({ row, name }) => {
    const mod = valueOf(fields, `Attack.${row}.Mod`);
    // "Use Int instead of Str or Dex" is a choice the player makes when it helps: a weapon whose own
    // ability is higher keeps it.
    if (!WEAPON_MODS.has(mod) || modifier(fields, mod.replace(' Mod', '')) > modifier(fields, ability)) return [];
    // Features like this work with weapons the character is trained with (MPMB's own scripts for them test
    // the row's proficiency box too); a weapon without proficiency keeps its ability.
    if (!isOn(fields, `Attack.${row}.Proficiency`)) return [];
    return [{ row, name }];
  });
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The field text with one term taken out: "Int+2" without "Int" is "2", "2+Int" without "Int" is "2";
 * null when the text holds no such term. Terms are what MPMB adds up in an AC field, joined by "+" or "-",
 * so "Int" is not found in "Int2" and "1" is not found in "10".
 */
export function withoutTerm(text: string, term: string): string | null {
  if (!term) return null;
  if (text === term) return '';
  if (text.endsWith(`+${term}`)) return text.slice(0, -term.length - 1);
  if (text.startsWith(`${term}+`)) return text.slice(term.length + 1);
  // "Int-1" without "Int" keeps the minus: "-1".
  if (text.startsWith(`${term}-`)) return text.slice(term.length);
  const at = text.search(new RegExp(`\\+${escape(term)}[+-]`));
  if (at < 0) return null;
  // "1+Int+2" without "Int": "1+2"; "1+Int-2": "1-2".
  return text.slice(0, at) + text.slice(at + term.length + 1);
}

/** The description with one name taken out of its list ("Ring, Stance" without "Stance"); null if it isn't there. */
export function withoutName(note: string, name: string): string | null {
  const names = note.split(', ');
  const at = names.indexOf(name);
  if (!name || at < 0) return null;
  names.splice(at, 1);
  return names.join(', ');
}

/**
 * The AC field that already holds this effect's bonus under its name, if one does and no other effect
 * that is on claims it. The app's record of an effect can fall behind the sheet (a restored backup, an
 * older copy of the character): switching on then takes over what is there instead of adding it again.
 */
function heldField(fields: FieldViews, effect: Effect, bonus: string, others: readonly Effect[]): AcField | undefined {
  return AC_FIELDS.find(
    (n) =>
      withoutTerm(valueOf(fields, acField(n)), bonus) !== null &&
      withoutName(valueOf(fields, acNote(n)), effect.name) !== null &&
      !claimedByOther(effect, others, n),
  );
}

/** Whether another effect that is on, with the same name, holds its bonus in this AC field. */
const claimedByOther = (effect: Effect, others: readonly Effect[], field: AcField): boolean =>
  others.some((o) => o.id !== effect.id && o.name === effect.name && o.applied?.ac?.field === field);

// ---- More changes: to hit, damage, speed, a skill's advantage, the attack marks ----

/** "2", "-1": a number as one term of what MPMB adds up in a field. */
const term = (n: number): string => String(n);
/** MPMB's value for "no bonus" in the blue boxes. */
const NO_BONUS = '0';
/** "dc" in the to-hit box marks a row the target saves against: no attack roll to raise. */
const isDcRow = (fields: FieldViews, row: number): boolean =>
  valueOf(fields, hitBonusField(row)).toLowerCase().startsWith('dc');
const bonusField = (kind: BonusKind, row: number): string =>
  kind === 'hit' ? hitBonusField(row) : damageBonusField(row);

/**
 * The rows a to-hit or damage bonus goes into: weapon attacks, the rows on Strength or Dexterity, whether the
 * character is proficient or not (a bonus to weapon attacks counts for every weapon). A row another effect moved
 * to another ability while it is on is still a weapon. Spells and cantrips (other abilities or none) stay as they are.
 */
export function bonusRows(fields: FieldViews, others: readonly Effect[] = []): { row: number; name: string }[] {
  const moved = new Set(others.flatMap((o) => (o.applied?.attacks ?? []).map((a) => `${a.row}:${a.weapon}`)));
  return readAttacks(fields).filter(
    ({ row, name }) =>
      (WEAPON_MODS.has(valueOf(fields, `Attack.${row}.Mod`)) || moved.has(`${row}:${name}`)) && !isDcRow(fields, row),
  );
}

/** The field's text with the bonus added as one more term: "1" with 2 is "1+2", MPMB's empty "0" becomes "2". */
const withBonus = (value: string, n: number): string =>
  value === '' || value === NO_BONUS ? term(n) : `${value}+${term(n)}`;

/** The sheet's unit for speeds: metric unless the sheet says imperial, as MPMB's SetProf reads it. */
export const speedUnit = (fields: FieldViews): 'ft' | 'm' =>
  valueOf(fields, 'Unit System') === 'imperial' ? 'ft' : 'm';
const SPEED_STEP = { ft: 5, m: 1.5 } as const;
/** An effect's speed change in the sheet's unit: 2 steps are 10 ft or 3 m. */
export const speedChange = (steps: number, unit: 'ft' | 'm'): number => Math.round(steps * SPEED_STEP[unit] * 10) / 10;

// The first number of a speed, the one MPMB reads as typed in ("9 m,\rFly 9 m": 9), with a decimal comma or point:
// https://regex101.com/?regex=%5Cd%2B(%3F%3A%5B.%2C%5D%5Cd%2B)%3F&testString=10%2C5%20m%2C%0DFly%209%20m
const FIRST_NUMBER = /\d+(?:[.,]\d+)?/;

/**
 * The speed text with its first number changed by `by` (never below 0), the rest (a fly speed on the next line)
 * as it is; null when the text has no number. MPMB keeps whatever differs from its own total as typed in, so
 * the change stays on top when species or class change the speed later.
 */
export function addedSpeed(text: string, by: number): string | null {
  const match = FIRST_NUMBER.exec(text);
  if (!match) return null;
  const comma = match[0].includes(',');
  const n = Math.max(0, Math.round((Number(match[0].replace(',', '.')) + by) * 10) / 10);
  const shown = comma ? String(n).replace('.', ',') : String(n);
  return text.slice(0, match.index) + shown + text.slice(match.index + match[0].length);
}

/** The first number of a speed; 0 when it has none. */
const speedNumber = (text: string): number => Number((FIRST_NUMBER.exec(text)?.[0] ?? '0').replace(',', '.'));

/**
 * A speed changed since the effect went on (a new species) loses only the effect's part. One the effect took down to 0
 * lost only what was there: 20 ft with an effect of -30 ft gets 20 ft back.
 */
const speedBack = (now: string, { before, value }: AppliedSpeed, by: number): string =>
  addedSpeed(now, speedNumber(value) === 0 ? speedNumber(before) : -by) ?? now;

/**
 * One speed field without an effect that others may have been switched on after: those are counted again from what was
 * there before it, and their records with them. Taking just its own part out is not enough once a later one took the
 * speed to 0: 20 ft with +10 ft and then -30 ft has no 10 ft left to lose, and the later one would bring 30 ft back.
 * Records that no longer lead up to the field's text (the speed was changed since) are left as they are. MPMB empties a
 * speed of 0 the next time it works out speeds, so an empty field counts as that 0.
 */
function speedWithout(
  now: string,
  effect: Effect,
  others: readonly Effect[],
  key: (typeof SPEED_FIELDS)[number][0],
  by: (effect: Effect) => number,
): { text: string; records: Map<string, AppliedSpeed> } {
  const own = effect.applied?.[key];
  if (!own) return { text: now, records: new Map() };
  const later = others.filter((o) => o.id !== effect.id && o.applied?.[key]);
  const records = new Map<string, AppliedSpeed>();
  let was = own.value;
  let text = own.before;
  // Each effect began with the speed the one before it left; at most one step per effect.
  later.forEach(() => {
    const next = later.find((o) => !records.has(o.id) && o.applied?.[key]?.before === was);
    if (!next) return;
    const value = addedSpeed(text, by(next)) ?? text;
    records.set(next.id, { before: text, value });
    was = next.applied?.[key]?.value ?? was;
    text = value;
  });
  const unchanged = was === now || (now.trim() === '' && speedNumber(was) === 0);
  return unchanged ? { text, records } : { text: speedBack(now, own, by(effect)), records: new Map() };
}

/** Both speeds without an effect: the changes to the sheet, and the other effects with their records after it. */
function speedsOff(fields: FieldViews, effect: Effect, others: readonly Effect[]): { steps: Step[]; others: Effect[] } {
  const by = ({ speed }: Effect): number => speedChange(speed, speedUnit(fields));
  const steps: Step[] = [];
  let after = [...others];
  SPEED_FIELDS.forEach(([key, field]) => {
    const now = valueOf(fields, field);
    const { text, records } = speedWithout(now, effect, others, key, by);
    if (text !== now) steps.push({ edit: field, text });
    after = after.map((o) => {
      const record = records.get(o.id);
      return record && o.applied ? { ...o, applied: { ...o.applied, [key]: record } } : o;
    });
  });
  return { steps, others: after };
}

const markOf = (fields: FieldViews, boxes: string): Edge =>
  edgeOf({ advantage: isOn(fields, `${boxes} Adv`), disadvantage: isOn(fields, `${boxes} Dis`) });

/**
 * The clicks that move a pair of boxes from one mark to another, the box that goes off first. Ticking one box
 * makes MPMB untick the other, but the page shows a click's result before MPMB answers: a quick second tap
 * would otherwise see both ticked (no mark) and leave the new one in.
 */
function pairSteps(fields: FieldViews, boxes: string, to: Edge): Step[] {
  const state = { advantage: isOn(fields, `${boxes} Adv`), disadvantage: isOn(fields, `${boxes} Dis`) };
  const off = markSteps(state, boxes, '');
  if (to === '') return off;
  const keep = `${boxes} ${to === 'adv' ? 'Adv' : 'Dis'}`;
  const already = to === 'adv' ? state.advantage : state.disadvantage;
  return [...off.filter((step) => !('click' in step) || step.click !== keep), ...(already ? [] : [{ click: keep }])];
}

/** MPMB's box pair for every attack roll. */
const ATTACK_BOXES = 'Att';

/** The "More changes" part of switching on: what goes into the sheet, recorded in `applied`. */
function moreOn(fields: FieldViews, effect: Effect, others: readonly Effect[], applied: Applied): Step[] {
  const steps: Step[] = [];
  const bonuses: NonNullable<Applied['bonuses']> = [];
  const kinds: [BonusKind, number][] = [
    ['hit', effect.hit],
    ['damage', effect.damage],
  ];
  kinds.forEach(([kind, n]) => {
    if (!n) return;
    bonusRows(fields, others).forEach(({ row, name }) => {
      const before = valueOf(fields, bonusField(kind, row));
      const value = withBonus(before, n);
      steps.push({ edit: bonusField(kind, row), text: value });
      bonuses.push({ row, weapon: name, kind, before, value });
    });
  });
  if (bonuses.length) applied.bonuses = bonuses;
  if (effect.speed) {
    SPEED_FIELDS.forEach(([key, field]) => {
      const before = valueOf(fields, field);
      const value = addedSpeed(before, speedChange(effect.speed, speedUnit(fields)));
      if (value === null) return;
      // Recorded also when 0 stays 0: once what took it to 0 is off, this effect's part has to come off the rest.
      if (value !== before) steps.push({ edit: field, text: value });
      applied[key] = { before, value };
    });
  }
  if (effect.skill) {
    const before = markOf(fields, effect.skill);
    // Already marked with advantage: nothing to tick, and switching off leaves the player's mark.
    if (before !== 'adv') {
      steps.push(...pairSteps(fields, effect.skill, 'adv'));
      applied.skill = { key: effect.skill, before };
    }
  }
  if (effect.attackEdge) {
    const before = markOf(fields, ATTACK_BOXES);
    if (before !== effect.attackEdge) {
      steps.push(...pairSteps(fields, ATTACK_BOXES, effect.attackEdge));
      applied.attackEdge = { before, value: effect.attackEdge };
    }
  }
  return steps;
}

/**
 * The row a weapon is in now: moving a row in the attack list takes its blue boxes along, so a bonus written into
 * row 1 can be in row 2 by the time the effect goes off. Its own row while the weapon is still there; otherwise
 * the first row holding that weapon with the effect's text still in the box, or any row holding it.
 */
function rowNow(fields: FieldViews, row: number, weapon: string, kind: BonusKind, value: string): number | null {
  const weaponIn = (r: number): boolean => valueOf(fields, `Attack.${r}.Weapon Selection`) === weapon;
  if (weaponIn(row)) return row;
  const rows = readAttacks(fields)
    .map((a) => a.row)
    .filter(weaponIn);
  return rows.find((r) => valueOf(fields, bonusField(kind, r)) === value) ?? rows[0] ?? null;
}

/** What stands in a row's damage bonus box without the effects that are on: what the player or MPMB put there. */
export const damageWithoutEffects = (fields: FieldViews, row: number, effects: readonly Effect[]): string =>
  effects.reduce(
    (text, { damage, applied }) => {
      const adds = applied?.bonuses?.some(
        (b) => b.kind === 'damage' && rowNow(fields, b.row, b.weapon, b.kind, b.value) === row,
      );
      return (adds ? withoutTerm(text, term(damage)) : null) ?? text;
    },
    valueOf(fields, damageBonusField(row)),
  );

/**
 * The "More changes" part of switching off: each change goes back as long as the sheet still shows it. A bonus
 * box the player typed more into since loses only this effect's number. The speeds: see speedsOff.
 */
function moreOff(fields: FieldViews, effect: Effect, applied: Applied): Step[] {
  const steps: Step[] = [];
  (applied.bonuses ?? []).forEach(({ row: was, weapon, kind, before, value }) => {
    const row = rowNow(fields, was, weapon, kind, value);
    if (row === null) return;
    const now = valueOf(fields, bonusField(kind, row));
    const n = kind === 'hit' ? effect.hit : effect.damage;
    const back = now === value ? before : n ? withoutTerm(now, term(n)) : null;
    if (back !== null && back !== now) steps.push({ edit: bonusField(kind, row), text: back });
  });
  const marks: [string, AppliedEdge | undefined][] = [
    [applied.skill?.key ?? '', applied.skill && { before: applied.skill.before, value: 'adv' }],
    [ATTACK_BOXES, applied.attackEdge],
  ];
  marks.forEach(([boxes, mark]) => {
    if (boxes && mark && markOf(fields, boxes) === mark.value) steps.push(...pairSteps(fields, boxes, mark.before));
  });
  return steps;
}

/**
 * The changes that switch an effect on, and what they changed (to keep with the effect). `others` are the
 * character's other effects: one of them that is on may hold a bonus under the same name.
 */
export function switchOn(
  fields: FieldViews,
  effect: Effect,
  others: readonly Effect[] = [],
): { steps: Step[]; applied: Applied } {
  const steps: Step[] = [];
  const applied: Applied = { attacks: [] };
  const bonus = acText(effect);
  const held = bonus ? heldField(fields, effect, bonus, others) : undefined;
  if (held) {
    // Already in the sheet: nothing to write, and switching off takes out just this bonus.
    const value = valueOf(fields, acField(held));
    const note = valueOf(fields, acNote(held));
    const before = withoutTerm(value, bonus) ?? '';
    const beforeNote = withoutName(note, effect.name) ?? '';
    applied.ac = { field: held, before, beforeNote, value, note };
  } else if (bonus) {
    // A free AC field if there is one; otherwise the bonus goes on top of the first one's.
    const free = AC_FIELDS.find((n) => valueOf(fields, acField(n)) === '' && valueOf(fields, acNote(n)) === '');
    const field = free ?? AC_FIELDS[0];
    const before = valueOf(fields, acField(field));
    const beforeNote = valueOf(fields, acNote(field));
    const value = before === '' ? bonus : `${before}+${bonus}`;
    const note = beforeNote === '' ? effect.name : `${beforeNote}, ${effect.name}`;
    steps.push({ edit: acField(field), text: value }, { edit: acNote(field), text: note });
    applied.ac = { field, before, beforeNote, value, note };
  }
  if (effect.weaponAbility) {
    const to = modValue(effect.weaponAbility);
    weaponRows(fields, effect.weaponAbility).forEach(({ row, name }) => {
      const before = valueOf(fields, `Attack.${row}.Mod`);
      if (before === to) return;
      steps.push({ edit: `Attack.${row}.Mod`, text: to });
      applied.attacks.push({ row, weapon: name, before });
    });
  }
  steps.push(...moreOn(fields, effect, others, applied));
  return { steps, applied };
}

/**
 * The attacks' own abilities back, wherever they are now: moving a row takes its ability along. An attack still in its
 * row goes first, so of two with the same weapon the moved one gets the row left over.
 */
function abilitiesBack(fields: FieldViews, effect: Effect, applied: Applied): Step[] {
  if (!effect.weaponAbility) return [];
  const to = modValue(effect.weaponAbility);
  const open = readAttacks(fields).filter(({ row }) => valueOf(fields, `Attack.${row}.Mod`) === to);
  const stays = ({ row, weapon }: Applied['attacks'][number]) =>
    valueOf(fields, `Attack.${row}.Weapon Selection`) === weapon;
  const back = (attack: Applied['attacks'][number]): Step[] => {
    const at = open.findIndex(({ row }) =>
      stays(attack) ? row === attack.row : valueOf(fields, `Attack.${row}.Weapon Selection`) === attack.weapon,
    );
    const [found] = at < 0 ? [] : open.splice(at, 1);
    return found ? [{ edit: `Attack.${found.row}.Mod`, text: attack.before }] : [];
  };
  return [...applied.attacks.filter(stays), ...applied.attacks.filter((attack) => !stays(attack))].flatMap(back);
}

/**
 * The changes that switch an effect off: each field it changed goes back, as long as it still holds what
 * the effect wrote (a field the player changed since keeps the player's value). An AC field where more
 * was added since (another effect on top, or MPMB's own bonus) loses only this effect's bonus and name.
 * Copies of the bonus under the effect's name that an older version of the app added twice (quick taps)
 * go too, so switching off once repairs such a sheet. `others`: as for switchOn.
 */
export function switchOff(fields: FieldViews, effect: Effect, others: readonly Effect[] = []): Step[] {
  const applied = effect.applied;
  if (!applied) return [];
  const steps: Step[] = [];
  const { ac } = applied;
  const bonus = acText(effect);
  AC_FIELDS.forEach((n) => {
    const was = { value: valueOf(fields, acField(n)), note: valueOf(fields, acNote(n)) };
    let { value, note } = was;
    if (ac?.field === n) {
      if (value === ac.value) {
        value = ac.before;
        note = note === ac.note ? ac.beforeNote : (withoutName(note, effect.name) ?? note);
      } else {
        const rest = withoutTerm(value, bonus);
        if (rest !== null) [value, note] = [rest, withoutName(note, effect.name) ?? note];
      }
    }
    // Repair for sheets from older versions of the app, where quick taps added the bonus twice: take out every
    // copy under this effect's name. Another effect that is on, with the same name, may hold the rest of this
    // field, so then nothing more goes. It can go once no saved character can hold such copies any more:
    // once the sync has a copy of every character, open each once and drop it.
    const claimed = claimedByOther(effect, others, n);
    for (let i = 0; !claimed && i < MAX_EFFECTS; i++) {
      const rest = withoutTerm(value, bonus);
      const restNote = withoutName(note, effect.name);
      if (rest === null || restNote === null) break;
      [value, note] = [rest, restNote];
    }
    if (value !== was.value) steps.push({ edit: acField(n), text: value });
    if (note !== was.note) steps.push({ edit: acNote(n), text: note });
  });
  steps.push(...abilitiesBack(fields, effect, applied));
  steps.push(...moreOff(fields, effect, applied), ...speedsOff(fields, effect, others).steps);
  return steps;
}

/**
 * One tap on an effect's switch: the sheet's changes and the effects after it. The effect is looked up
 * by id in `effects`, the list as it is now, never taken from what the page showed when it was tapped:
 * a second tap that comes before the page has caught up with the first would otherwise see the effect
 * still off and add its bonus a second time (each such tap raised the AC again).
 */
export function toggle(
  fields: FieldViews,
  effects: readonly Effect[],
  id: string,
  acEdge: Edge = '',
): { steps: Step[]; effects: Effect[]; acEdge: Edge } {
  const effect = effects.find((e) => e.id === id);
  if (!effect) return { steps: [], effects: [...effects], acEdge };
  if (effectOn(effect)) {
    const steps = switchOff(fields, effect, effects);
    // The "attacks against you" mark lives in the app, not the sheet: back to what it was, unless changed since.
    const against = effect.applied?.against;
    const edge = against && acEdge === against.value ? against.before : acEdge;
    const after = speedsOff(fields, effect, effects).others;
    // A quick change is done once it is off.
    const rest = effect.quick
      ? after.filter((e) => e.id !== id)
      : after.map((e) => (e.id === id ? { ...e, applied: null } : e));
    return { steps, effects: rest, acEdge: edge };
  }
  const { steps, applied } = switchOn(fields, effect, effects);
  if (effect.against && effect.against !== acEdge) applied.against = { before: acEdge, value: effect.against };
  return {
    steps,
    effects: effects.map((e) => (e.id === id ? { ...e, applied } : e)),
    acEdge: applied.against ? effect.against : acEdge,
  };
}

/**
 * What the effects that are on add to the AC right now, and their names, for the AC tile: their numbers plus the
 * abilities' modifiers as the sheet shows them now, which is what MPMB adds. An effect without an AC part (weapon
 * attacks only) adds nothing and isn't named.
 */
export function acFromEffects(
  fields: FieldViews,
  effects: readonly Effect[],
  nameOf: (effect: Effect) => string = (effect) => effect.name,
): { bonus: number; names: string[] } {
  const adding = effects.filter((e) => e.applied?.ac);
  const bonus = adding.reduce(
    (sum, e) => sum + e.acNumber + (e.acAbility ? (numberOf(fields, `${e.acAbility} Mod`) ?? 0) : 0),
    0,
  );
  return { bonus, names: adding.map(nameOf) };
}
