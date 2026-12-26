// What the play view writes into the sheet for hit points, hit dice, exhaustion and rests: each function gives the
// steps of one tap, in order. The arithmetic is in rules.ts; here are MPMB's fields and how it writes a value in them
// (an empty box for full health, for no temporary hit points and for nothing used).
import type { FieldViews } from '../worker/views.ts';
import { companionFields } from './companions.ts';
import type { Companion } from './companions.ts';
import { readHitPoints } from './read.ts';
import type { HitDice, HitPoints } from './read.ts';
import {
  applyDamage,
  applyHealing,
  DEATH_SAVE_BOXES,
  endRaise,
  hpText,
  maxNow,
  tickedDeathSaves,
  usedText,
} from './rules.ts';
import type { DeathSave, HpChange, RestEdits } from './rules.ts';

/** A text typed into a field, as the session makes it. */
export interface Edit {
  edit: string;
  text: string;
}

/** A click on a check box, as the session makes it. */
export interface Click {
  click: string;
}

/** Hit points on the sheet and where they are written: the character's, or a companion page's. */
export interface HpPlace {
  hp: Pick<HitPoints, 'current' | 'max' | 'temp' | 'lowered' | 'raised'>;
  current: string;
  temp: string;
  /** MPMB's "current maximum" box; a companion page has none, so nothing lowers or raises a companion's maximum. */
  maxBox: string | null;
  /** The ticked death save boxes. */
  deathSaves: string[];
}

export const characterHp = (fields: FieldViews): HpPlace => ({
  hp: readHitPoints(fields),
  current: 'HP Current',
  temp: 'HP Temp',
  maxBox: 'HP Max Current',
  deathSaves: tickedDeathSaves(fields),
});

export function companionHp(companion: Pick<Companion, 'hp' | 'prefix' | 'tickedDeathSaves'>): HpPlace {
  const names = companionFields(companion.prefix);
  const { current, max, temp } = companion.hp;
  return {
    hp: { current, max, temp, lowered: null, raised: null },
    current: names.hpCurrent,
    temp: names.hpTemp,
    maxBox: null,
    deathSaves: companion.tickedDeathSaves,
  };
}

/** Hit points now: an empty field means full health, at the lowered or raised maximum while there is one. */
export const currentHp = (hp: HpPlace['hp']): number => hp.current ?? maxNow(hp) ?? 0;

const tempText = (n: number): string => (n > 0 ? String(n) : '');

function hitPointSteps(place: HpPlace, next: HpChange): (Edit | Click)[] {
  const { hp, maxBox } = place;
  const before = currentHp(hp);
  // `raised` is left out when the raise stays as it was.
  const raised = next.raised === undefined ? hp.raised : next.raised;
  const steps: (Edit | Click)[] = [];
  if (maxBox !== null && (next.lowered !== hp.lowered || raised !== hp.raised))
    steps.push({ edit: maxBox, text: String(raised ?? next.lowered ?? '') });
  // Under a lowered or raised maximum the hit points get written as a number, as empty means the full maximum.
  if (next.current !== before || ((next.lowered !== null || raised !== null) && hp.current === null))
    steps.push({ edit: place.current, text: hpText(next.current, hp.max, raised) });
  if (next.temp !== (hp.temp ?? 0)) steps.push({ edit: place.temp, text: tempText(next.temp) });
  // Back above 0 hit points: the death saves start over.
  if (before === 0 && next.current > 0) steps.push(...place.deathSaves.map((click) => ({ click })));
  return steps;
}

/** `lowersMax`: the maximum drops by the damage too (Life Drain); only where there is a box for it. */
export const damageSteps = (place: HpPlace, amount: number, lowersMax = false): (Edit | Click)[] =>
  hitPointSteps(place, applyDamage(place.hp, amount, lowersMax && place.maxBox !== null));

/** `raisesMax`: the maximum goes up by the amount too (Aid); only where there is a box for it. */
export const healSteps = (place: HpPlace, amount: number, raisesMax = false): (Edit | Click)[] =>
  hitPointSteps(place, applyHealing(place.hp, amount, raisesMax && place.maxBox !== null));

/** Temporary hit points don't add up (SRD 5.2.1): the new number replaces the old one. */
export const tempSteps = (place: HpPlace, amount: number): Edit[] => [{ edit: place.temp, text: tempText(amount) }];

/** A raised maximum ran out early (Aid lasts 8 hours); hit points above the normal maximum go with it. */
export function endRaiseSteps(fields: FieldViews): Edit[] {
  const { hp } = characterHp(fields);
  const { current } = endRaise(hp);
  const steps: Edit[] = [{ edit: 'HP Max Current', text: '' }];
  if (current !== currentHp(hp) || hp.current === null)
    steps.push({ edit: 'HP Current', text: hpText(current, hp.max, null) });
  return steps;
}

/** A lowered maximum is whole again; hit points stay where they are. */
export function restoreMaxSteps(fields: FieldViews): Edit[] {
  const { hp } = characterHp(fields);
  const steps: Edit[] = [{ edit: 'HP Max Current', text: '' }];
  if (hp.current === null) steps.push({ edit: 'HP Current', text: hpText(currentHp(hp), hp.max, hp.raised) });
  return steps;
}

/** A hit die spent (1) or taken back (-1). */
export const hitDieSteps = (die: Pick<HitDice, 'row' | 'used'>, by: 1 | -1): Edit[] => [
  { edit: `HD${die.row} Used`, text: usedText(die.used + by) },
];

export const exhaustionSteps = (level: number): Edit[] => [
  { edit: 'Condition.Exhaustion', text: level > 0 ? String(level) : '' },
];

/**
 * A tap on one of a row's three boxes, `box` counted from 1: ticks one, or takes a tick away. The app shows the ticks as
 * a count, from the left, but a PDF from Acrobat can have only its third box ticked. So a tap on a lit box clicks the
 * last one ticked, and on an empty box the first one free, whichever boxes those are.
 */
function deathSaveSteps(boxes: string[], ticked: string[], box: number): Click[] {
  const on = boxes.filter((name) => ticked.includes(name));
  const click = box <= on.length ? on.at(-1) : boxes.find((name) => !ticked.includes(name));
  return click === undefined ? [] : [{ click }];
}

export const characterDeathSaveSteps = (fields: FieldViews, kind: DeathSave, box: number): Click[] =>
  deathSaveSteps(DEATH_SAVE_BOXES[kind], tickedDeathSaves(fields), box);

export const companionDeathSaveSteps = (
  companion: Pick<Companion, 'prefix' | 'tickedDeathSaves'>,
  kind: DeathSave,
  box: number,
): Click[] => deathSaveSteps(companionFields(companion.prefix).deathSaves(kind), companion.tickedDeathSaves, box);

/** A rest or dawn (rules.ts): the values first, then the boxes to untick. */
export const restSteps = (edits: RestEdits): (Edit | Click)[] => [
  ...Object.entries(edits.values).map(([edit, text]) => ({ edit, text })),
  ...edits.untick.map((click) => ({ click })),
];
