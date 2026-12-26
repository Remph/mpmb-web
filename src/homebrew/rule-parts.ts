// The parts of the play view that a house rule can fill without a change there: a card, a tile among the actions, a short
// rest and a line of the print. A rule says what it fills in a parts.ts in its folder; parts.ts beside this file lists them.
import type { Component } from 'svelte';
import type { Texts } from '../i18n.ts';
import type { RestEdits } from '../play/rules.ts';
import type { FieldViews } from '../worker/views.ts';
import type { HouseRule, RuleTexts } from './house-rule.ts';
import type { HomebrewKey, RuleValues } from './rules.ts';

/** What a rule's card gets. `onchange` keeps a new value with the character. */
export interface CardProps<Value> {
  value: Value;
  disabled: boolean;
  onchange: (value: Value) => void;
  t: Texts;
}

export interface RuleTile {
  /** The row of the Actions card it stands in, before the sheet's own actions. */
  kind: 'action' | 'bonus' | 'reaction';
  name: string;
  /** Small, beside the name: "12/30". */
  note: string;
  /** The rule's card says the note too: screen readers then hear it there, and here only the name. */
  noteOnCard?: boolean;
  /** Lights the tile up: it can be used now. */
  ready?: boolean;
  /** The text a tap opens, one paragraph a line. None: the tile only shows. */
  lines: string[];
}

/** A line under Limited features on the print: a name and a count to write on ("__ / 30"). */
export interface RulePrintRow {
  name: string;
  /** Small, beside the name. */
  note?: string;
  left: number;
  max: number;
}

/** The parts, each optional. `own` are the rule's texts in the language on screen. */
export interface PartsOf<Value, Own> {
  /** A card in the left column of the play view, under Defences. */
  card?: Component<CardProps<Value>>;
  /** A tile on the Actions card, or null for none right now. */
  tile?: (value: Value, own: Own) => RuleTile | null;
  shortRest?: {
    /** What the question before a short rest says about it. */
    line: (own: Own) => string;
    /** What the rest changes on the sheet besides its own. Of two rules that set the same field, the later on the list counts. */
    edits: (fields: FieldViews) => RestEdits;
  };
  printRow?: (value: Value, own: Own) => RulePrintRow;
}

/** One rule's parts as the list holds them: what a value is, only the rule itself knows. */
export interface RuleParts extends PartsOf<RuleValues[keyof RuleValues], RuleTexts> {
  rule: HouseRule<HomebrewKey>;
}

/** Says which parts a rule fills. */
export const ruleParts = <Key extends HomebrewKey, Own extends RuleTexts, Name extends string, Value>(
  rule: HouseRule<Key, Own, Name, Value>,
  parts: PartsOf<NoInfer<Value>, NoInfer<Own>>,
): RuleParts =>
  // The rule's own type ends here. What the list hands to its parts is always read by the rule's own `read` (parts.ts).
  ({ rule, ...parts }) as unknown as RuleParts;
