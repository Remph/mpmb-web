// The roll the card shows: a tap on a to-hit, a save, a skill or
// initiative rolls at once with the mark on the sheet, and the card at the bottom of the play view shows it.
// One roll at a time: the next tap replaces it. The rolls never leave this browser (sharing waits for sync).
import { critical, formulaText, natural, plus, rollD20, rollFormula, totalAtLeast } from '../dice/dice.ts';
import type { D20Roll, Formula, FormulaRoll, RollMode } from '../dice/dice.ts';
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import type { AttackExtras, ExtraDamage } from './attack-damage.ts';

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
  /** What an attack's words add to its damage; the card has a switch for each. */
  extras?: AttackExtras;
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
  /** The damage box's second part, for a creature beside the one hit or for one that moves: its own roll, never critical. */
  second?: DamageAsk;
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

export type Shown = HealShown | { kind: 'd20'; ask: D20Ask; roll: D20Roll; total: number } | DamageShown;

/** A damage roll on the card. */
export interface DamageShown {
  kind: 'damage';
  ask: DamageAsk;
  crit: boolean;
  slot: number | null;
  roll: FormulaRoll;
  /**
   * The dice of every extra, by its key, thrown together with the weapon's own, switched on or not: a switch flipped
   * after the roll adds or takes away its dice, and the others stay as they fell.
   */
  extra: Record<string, FormulaRoll>;
  /** Whether it was rolled with the weapon in two hands: other dice, so changing that takes a new roll. */
  twoHands: boolean;
}

/** The key of a versatile weapon's two hands among its switches. */
const TWO_HANDS = 'two hands';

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
  /** The extra damage the player switched, by weapon and extra; one that isn't here is as the attack's words say. */
  private switched: Record<string, boolean> = $state({});

  /** Rolls a d20 for `ask`, in the sheet's mode unless the card's "again with advantage" asks for another. */
  d20(ask: D20Ask, { mode = ask.mode, from }: { mode?: RollMode; from?: HTMLElement } = {}) {
    if (from) this.slot = ask.damage?.upcast?.level ?? null;
    const roll = rollD20(mode);
    this.show({ kind: 'd20', ask, roll, total: roll.result + ask.bonus }, from);
  }

  /** Rolls an attack's damage; a critical hit throws every die twice. */
  damage(ask: DamageAsk, { crit = false, from }: { crit?: boolean; from?: HTMLElement } = {}) {
    if (from) this.slot = ask.upcast?.level ?? null;
    const twoHands = this.twoHands(ask);
    const throwIt = (formula: Formula): FormulaRoll => rollFormula(crit ? critical(formula) : formula);
    const roll = throwIt(ownFormula(ask, this.slot, twoHands));
    const extra = Object.fromEntries((ask.extras?.list ?? []).map((one) => [one.key, throwIt(one.formula)]));
    this.show({ kind: 'damage', ask, crit, slot: ask.upcast ? this.slot : null, roll, extra, twoHands }, from);
  }

  /** The extras that count now. */
  extrasOn(ask: DamageAsk): ExtraDamage[] {
    return ask.extras?.list.filter((one) => this.isExtraOn(ask, one)) ?? [];
  }

  isExtraOn(ask: DamageAsk, extra: ExtraDamage): boolean {
    return this.switched[`${ask.extras?.weapon ?? ''}|${extra.key}`] ?? extra.on;
  }

  /** Whether a versatile weapon is held in two hands. */
  twoHands({ extras }: DamageAsk): boolean {
    return !!extras?.twoHanded && !!this.switched[`${extras.weapon}|${TWO_HANDS}`];
  }

  /** A tap on an extra's switch. It stays for the weapon's next rolls, until the character is closed. */
  flipExtra(ask: DamageAsk, extra: ExtraDamage) {
    this.switched[`${ask.extras?.weapon ?? ''}|${extra.key}`] = !this.isExtraOn(ask, extra);
  }

  flipHands(ask: DamageAsk) {
    this.switched[`${ask.extras?.weapon ?? ''}|${TWO_HANDS}`] = !this.twoHands(ask);
  }

  /** Every switch as the attacks' words say: for the next character, whose weapon may have the same name. */
  forgetSwitches() {
    this.switched = {};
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

/** The attack's own damage, without extras: at the slot level, and with a versatile weapon's bigger dice in two hands. */
function ownFormula(ask: DamageAsk, slot: number | null, twoHands: boolean): Formula {
  const formula = formulaAt(ask, slot);
  const inTwo = twoHands ? ask.extras?.twoHanded : null;
  return inTwo ? { ...formula, groups: [...inTwo.groups, ...formula.groups.slice(1)] } : formula;
}

/**
 * "2d10+4" for the card's damage button: with the extras that count, doubled after a natural 20, grown with a higher
 * slot. `twoHands` is for a roll already on the card, which stays as it was thrown.
 */
export function damageText(ask: DamageAsk, crit: boolean, slot: number | null = null, twoHands = dice.twoHands(ask)) {
  const own = ownFormula(ask, slot, twoHands);
  const formula = dice.extrasOn(ask).reduce((sum, extra) => plus(sum, extra.formula, 1), own);
  return formulaText(crit ? critical(formula) : formula);
}

/** What a 1 or a 2 counts as with Great Weapon Fighting. */
const LOW_DIE_COUNTS = 3;
/** The least a die of this roll counts: 3 with Great Weapon Fighting, else what it shows. */
export function leastDie({ ask, twoHands }: DamageShown): number {
  const lowDice = ask.extras?.lowDice;
  return lowDice === 'always' || (lowDice === 'two-handed' && twoHands) ? LOW_DIE_COUNTS : 1;
}

/** The rolled damage by type, the attack's own first: "10 Slashing", "9 Fire" (a creature may resist only one). */
export function damageByType(shown: DamageShown): { type: string; sum: number }[] {
  const least = leastDie(shown);
  const rolled = dice.extrasOn(shown.ask).flatMap((extra) => {
    const roll = shown.extra[extra.key];
    return roll ? [{ type: extra.type || shown.ask.type, roll }] : [];
  });
  return [{ type: shown.ask.type, roll: shown.roll }, ...rolled].reduce<{ type: string; sum: number }[]>(
    (sums, { type, roll }) => {
      const sum = totalAtLeast(roll, least);
      const same = sums.find((one) => one.type.toLowerCase() === type.toLowerCase());
      if (!same) return [...sums, { type, sum }];
      return sums.map((one) => (one === same ? { ...one, sum: one.sum + sum } : one));
    },
    [],
  );
}

/** The card's head: "+2 Halberd attack roll", "+2 Halberd damage", "+2 Halberd critical damage". */
export function titleOf(shown: Shown, t: Texts): string {
  if (shown.kind === 'd20') return shown.ask.title;
  if (shown.kind === 'heal')
    return fill(shown.how === 'action' ? t.diceDrankAction : t.diceDrankBonus, { name: shown.name });
  return fill(shown.crit ? t.diceCritTitle : t.diceDamageTitle, { name: shown.ask.name });
}

export function totalOf(shown: Shown): number {
  if (shown.kind === 'damage') return damageByType(shown).reduce((total, { sum }) => total + sum, 0);
  return shown.total;
}

/** What a screen reader hears after a roll: "Stealth: 7". */
export const spokenOf = (shown: Shown | null, t: Texts): string =>
  shown ? fill(t.diceSpoken, { title: titleOf(shown, t), total: totalOf(shown) }) : '';
