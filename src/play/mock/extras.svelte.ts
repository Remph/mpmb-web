// MOCK-UP, not for main. Extra damage of an attack, read from the text MPMB writes under it.
import { parseFormula, plus, formulaText, critical } from '../../dice/dice.ts';
import type { Formula } from '../../dice/dice.ts';
import type { Attack } from '../read.ts';
import { isOn, valueOf } from '../read.ts';
import type { FieldViews } from '../../worker/views.ts';

const picked = (typeof localStorage === 'undefined' ? '' : (localStorage.getItem('mpmb-web.mock-pick') ?? '')).split(
  ',',
);
export const mock = (token: string): boolean => picked.includes(token);
export const mockOn = (): boolean => mock('card') || mock('row');

const de = () => document.documentElement.lang === 'de';
export const word = (en: string, german: string): string => (de() ? german : en);

export interface Extra {
  key: string;
  /** "+2d6", "+4". */
  amount: string;
  label: string;
  formula: Formula;
  /** '' = the weapon's own type. */
  type: string;
  on: boolean;
}
export interface Extras {
  list: Extra[];
  /** 1 and 2 count as 3. */
  floor: 'always' | 'two-handed' | '';
  /** The die in two hands, "1d10", for a versatile weapon. */
  grip: Formula | null;
  gripKey: string;
}

class Switches {
  set: Record<string, boolean> = $state({});
  is = (key: string, start: boolean): boolean => this.set[key] ?? start;
  flip = (key: string, start: boolean) => {
    this.set[key] = !this.is(key, start);
  };
}
export const switches = new Switches();

const DAMAGE = /^(?:([^:]+): )?\+(\d+d\d+) ?([A-Z][a-z]+)? (?:damage|dmg)(.*)$/;

export function extrasOf(attack: Attack, fields: FieldViews): Extras {
  const parts = attack.description.split(';').map((p) => p.trim());
  const list = parts.flatMap((part): Extra[] => {
    const m = DAMAGE.exec(part);
    const formula = m?.[2] ? parseFormula(m[2]) : null;
    if (!m || !formula) return [];
    const rest = (m[4] ?? '').replace(/^[ ,(]+|\)$/g, '').replace(/, DC.*$/, '');
    const when = m[1] ? `vs ${m[1]}` : rest.startsWith('DC') || rest.startsWith('or') ? '' : rest;
    const type = m[3] ?? '';
    return [
      {
        key: `${attack.name}|${part}`,
        amount: `+${m[2] ?? ''}`,
        label: [type || (when ? '' : attack.damageType), when].filter(Boolean).join(' '),
        formula,
        type,
        on: when === '',
      },
    ];
  });
  const feat = featWith(fields, /Proficiency Bonus to the damage of .*Heavy/);
  if (feat && /heavy/i.test(attack.description) && !/gwm/i.test(attack.name)) {
    const bonus = Number(valueOf(fields, 'Proficiency Bonus'));
    list.push({
      key: `${attack.name}|feat`,
      amount: `+${bonus}`,
      label: feat,
      formula: { groups: [], bonus },
      type: '',
      on: true,
    });
  }
  const versatile = /versatile \((\d+d\d+)\)/i.exec(attack.description);
  const floor = /1 or 2 on damage die are 3( when two-handed)?/.exec(attack.description);
  return {
    list,
    floor: floor ? (floor[1] ? 'two-handed' : 'always') : '',
    grip: versatile?.[1] ? parseFormula(versatile[1]) : null,
    gripKey: `${attack.name}|grip`,
  };
}

export const gripOn = (x: Extras): boolean => x.grip !== null && switches.is(x.gripKey, false);
export const baseOf = (formula: Formula, x: Extras): Formula =>
  gripOn(x) && x.grip ? { groups: x.grip.groups, bonus: formula.bonus } : formula;
export const isOnNow = (e: Extra): boolean => switches.is(e.key, e.on);
export const floorOf = (x: Extras): number => (x.floor === 'always' || (x.floor === 'two-handed' && gripOn(x)) ? 3 : 0);

/** Everything switched on, as one formula. */
export const combined = (formula: Formula, x: Extras, crit = false): Formula => {
  const all = x.list.filter(isOnNow).reduce((sum, e) => plus(sum, e.formula, 1), baseOf(formula, x));
  return crit ? critical(all) : all;
};
export const combinedText = (formula: Formula, x: Extras, crit = false): string =>
  formulaText(combined(formula, x, crit));

/** The name of the feat whose text on the sheet says `words`, without its "[choice]"; '' without one. */
function featWith(fields: FieldViews, words: RegExp): string {
  const row = [1, 2, 3, 4, 5, 6].find((n) => words.test(valueOf(fields, `Feat Description ${n}`)));
  return row ? valueOf(fields, `Feat Name ${row}`).replace(/ \[.*$/, '') : '';
}
export const reducingFeat = (fields: FieldViews): string =>
  featWith(fields, /damage dealt to me .* reduced by .*Proficiency Bonus/);

/** "−4" while heavy armour is worn. */
export function lessDamage(fields: FieldViews): number {
  if (!mock('hamA') && !mock('hamB')) return 0;
  const feat = reducingFeat(fields);
  return feat && isOn(fields, 'Heavy Armor') ? Number(valueOf(fields, 'Proficiency Bonus')) : 0;
}
