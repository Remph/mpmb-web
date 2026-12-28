// The roll the card shows: a tap on a to-hit, a save, a skill or
// initiative rolls at once with the mark on the sheet, and the card at the bottom of the play view shows it.
// One roll at a time: the next tap replaces it. The rolls never leave this browser (sharing waits for sync).
import { combinedText, isOnNow, mockOn, floorOf, baseOf } from './mock/extras.svelte.ts';
import type { Extras } from './mock/extras.svelte.ts';
import { critical, formulaText, natural, plus, rollD20, rollFormula } from '../dice/dice.ts';
import type { D20Roll, Formula, FormulaRoll, RollMode } from '../dice/dice.ts';
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';

/** An attack's damage, for the card's main button after its attack roll. */
export interface DamageAsk {
  /** "+2 Halberd". */
  name: string;
  formula: Formula;
  /** "Slashing", or "". */
  type: string;
  /**
   * A spell that deals more with a higher slot (MPMB's "8d6+3+1d6/SL"): its own level and what each level above
   * adds. The card then has a slot level to step up.
   */
  upcast?: { level: number; per: Formula };
  extras?: Extras;
}

/** The highest spell slot level. */
export const TOP_SLOT = 9;

interface D20Ask {
  /** What the card's head says: "+2 Halberd attack roll", "Stealth", "Wisdom saving throw". */
  title: string;
  bonus: number;
  /** The mode the sheet's mark asks for. */
  mode: RollMode;
  /** Opens the advantage pop-up of the roll the card shows (the tap used to do that). */
  mark?: () => void;
  /** An attack's damage: the card offers it next. */
  damage?: DamageAsk;
}

/** A healing potion drunk from the inventory: already applied to the hit points when the card shows it. */
export interface HealShown {
  kind: 'heal';
  /** "Potion of Healing". */
  name: string;
  /** An action heals the full value (the group's house rule), a bonus action rolls. */
  how: 'action' | 'bonus';
  formula: Formula;
  /** The dice of a bonus action, null for an action. */
  roll: FormulaRoll | null;
  total: number;
  /** Hit points after drinking, and the maximum. */
  hp: number;
  max: number;
  /** Potions of this kind left on the row, null when the row doesn't count them. */
  left: number | null;
  /** Puts the hit points and the count back, as before the drink. */
  undo: () => void;
  /** Whether Undo still can: false once something else changed the hit points or the count (it would wipe that out). */
  canUndo: () => boolean;
}

export type Shown =
  | HealShown
  | { kind: 'd20'; ask: D20Ask; roll: D20Roll; total: number }
  | {
      kind: 'damage';
      ask: DamageAsk;
      crit: boolean;
      slot: number | null;
      roll: FormulaRoll;
      more?: Record<string, FormulaRoll>;
      floor?: number;
    };

class Dice {
  /** What the card shows, or null when it is closed. */
  shown: Shown | null = $state(null);
  /** Counts the rolls, so the card can tell a new roll from the same one (and announce it again). */
  count = $state(0);
  /**
   * The number on the sheet the roll came from: the card outlines it and hands the focus back to it when
   * it closes. A roll from the card's own buttons (damage, again) keeps it. Raw: a DOM element, never a proxy.
   */
  from: HTMLElement | null = $state.raw(null);
  /**
   * The slot level the card's damage is for, when the damage grows with it; null otherwise. A roll from the sheet
   * starts at the spell's own level; the card's stepper changes it for the next damage roll.
   */
  slot: number | null = $state(null);

  /** Rolls a d20 for `ask`, in the sheet's mode unless the card's "again with advantage" asks for another. */
  d20(ask: D20Ask, { mode = ask.mode, from }: { mode?: RollMode; from?: HTMLElement } = {}) {
    if (from) this.slot = ask.damage?.upcast?.level ?? null;
    const roll = rollD20(mode);
    this.show({ kind: 'd20', ask, roll, total: roll.result + ask.bonus }, from);
  }

  /** Rolls an attack's damage; a critical hit throws every die twice. */
  damage(ask: DamageAsk, { crit = false, from }: { crit?: boolean; from?: HTMLElement } = {}) {
    if (from) this.slot = ask.upcast?.level ?? null;
    const formula = ask.extras ? baseOf(ask.formula, ask.extras) : formulaAt(ask, this.slot);
    const roll = rollFormula(crit ? critical(formula) : formula);
    if (ask.extras) {
      const more = Object.fromEntries(
        ask.extras.list.map((e) => [e.key, rollFormula(crit ? critical(e.formula) : e.formula)]),
      );
      this.show({ kind: 'damage', ask, crit, slot: null, roll, more, floor: floorOf(ask.extras) }, from);
      return;
    }
    this.show({ kind: 'damage', ask, crit, slot: ask.upcast ? this.slot : null, roll }, from);
  }

  /** The card's slot level stepper: from the spell's own level up to 9. */
  setSlot(slot: number) {
    this.slot = slot;
  }

  /** Shows a drunk potion; the inventory has already written its healing. */
  heal(shown: Omit<HealShown, 'kind'>, { from }: { from?: HTMLElement } = {}) {
    if (from) this.slot = null;
    this.show({ kind: 'heal', ...shown }, from);
  }

  close() {
    this.shown = null;
    this.from = null;
    this.slot = null;
  }

  private show(shown: Shown, from: HTMLElement | undefined) {
    this.shown = shown;
    if (from) this.from = from;
    this.count += 1;
  }
}

export const dice = new Dice();

/** Whether the attack roll on the card is a critical hit: a natural 20 on the die that counts. */
export const isCritical = (shown: Shown): boolean => shown.kind === 'd20' && natural(shown.roll) === 'nat20';

/** The damage at a slot level: the spell's own level (or no slot at all) adds nothing. */
export const formulaAt = (ask: DamageAsk, slot: number | null): Formula =>
  ask.upcast && slot !== null ? plus(ask.formula, ask.upcast.per, slot - ask.upcast.level) : ask.formula;

/** "2d10+4" for the card's damage button: doubled after a natural 20, grown with a higher slot. */
export const damageText = (ask: DamageAsk, crit: boolean, slot: number | null = null): string =>
  mockOn() && ask.extras
    ? combinedText(ask.formula, ask.extras, crit)
    : formulaText(crit ? critical(formulaAt(ask, slot)) : formulaAt(ask, slot));

/** The card's head: "+2 Halberd attack roll", "+2 Halberd damage", "+2 Halberd critical damage". */
export function titleOf(shown: Shown, t: Texts): string {
  if (shown.kind === 'd20') return shown.ask.title;
  if (shown.kind === 'heal')
    return fill(shown.how === 'action' ? t.diceDrankAction : t.diceDrankBonus, { name: shown.name });
  return fill(shown.crit ? t.diceCritTitle : t.diceDamageTitle, { name: shown.ask.name });
}

export function totalOf(shown: Shown): number {
  if (shown.kind === 'damage' && shown.more) return byType(shown).reduce((a, b) => a + b.sum, 0);
  if (shown.kind === 'damage') return shown.roll.total;
  return shown.total;
}

/** What a screen reader hears after a roll: "Stealth: 7". */
export const spokenOf = (shown: Shown | null, t: Texts): string =>
  shown ? fill(t.diceSpoken, { title: titleOf(shown, t), total: totalOf(shown) }) : '';

const summed = (roll: FormulaRoll, floor: number): number =>
  roll.rolls.reduce((a, r) => a + r.group.sign * r.dice.reduce((x, d) => x + Math.max(d, floor), 0), 0) +
  roll.formula.bonus;

/** MOCK: the damage per type, the weapon's own first. */
export function byType(shown: Extract<Shown, { kind: 'damage' }>): { type: string; sum: number }[] {
  const floor = shown.floor ?? 0;
  const sums = new Map([[shown.ask.type, summed(shown.roll, floor)]]);
  for (const e of shown.ask.extras?.list ?? []) {
    const roll = shown.more?.[e.key];
    if (!roll || !isOnNow(e)) continue;
    const type = e.type || shown.ask.type;
    sums.set(type, (sums.get(type) ?? 0) + summed(roll, floor));
  }
  return [...sums].map(([type, sum]) => ({ type, sum }));
}
