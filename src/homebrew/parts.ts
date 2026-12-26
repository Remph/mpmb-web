// Which house rules fill a part of the play view (rule-parts.ts), and what fills it for the open character. Not in rules.ts:
// the storage reads that one, and would load every card with it.
import type { Texts } from '../i18n.ts';
import type { RestEdits } from '../play/rules.ts';
import type { FieldViews } from '../worker/views.ts';
import { ruleTexts } from './house-rule.ts';
import type { HomebrewSwitches } from './per-campaign.ts';
import type { RuleParts, RulePrintRow, RuleTile } from './rule-parts.ts';
import type { HomebrewKey, RuleValues } from './rules.ts';
import { shortRestHalfHpParts } from './short-rest-half-hp/parts.ts';
import { ultChargesParts } from './ult-charges/parts.ts';

/** Within one part they come in this order. */
export const RULE_PARTS: readonly RuleParts[] = [ultChargesParts, shortRestHalfHpParts];

/** A rule that is on, with what it remembers for the open character. */
export interface RuleInPlay {
  key: HomebrewKey;
  parts: RuleParts;
  /** The name its value is kept under; undefined when it remembers nothing. */
  name: keyof RuleValues | undefined;
  value: RuleValues[keyof RuleValues];
}

/** The rules that are on and fill a part. What a rule that is off remembers stays with the character. */
export const rulesInPlay = (
  on: HomebrewSwitches,
  kept: RuleValues | undefined,
  all: readonly RuleParts[] = RULE_PARTS,
): RuleInPlay[] =>
  all
    .filter(({ rule }) => on[rule.key])
    .map((parts) => {
      const { key, value } = parts.rule;
      const name = value?.name as keyof RuleValues | undefined;
      return { key, parts, name, value: value?.read(name && kept?.[name]) as RuleInPlay['value'] };
    });

/** The tiles for the Actions card. */
export const ruleTiles = (rules: readonly RuleInPlay[], t: Texts): (RuleTile & { key: HomebrewKey })[] =>
  rules.flatMap(({ key, parts, value }) => {
    const tile = parts.tile?.(value, ruleTexts(parts.rule, t));
    return tile ? [{ ...tile, key }] : [];
  });

/** The lines for the print's Limited features. */
export const rulePrintRows = (rules: readonly RuleInPlay[], t: Texts): (RulePrintRow & { key: HomebrewKey })[] =>
  rules.flatMap(({ key, parts, value }) =>
    parts.printRow ? [{ ...parts.printRow(value, ruleTexts(parts.rule, t)), key }] : [],
  );

/** What the question before a short rest adds. */
export const shortRestLines = (rules: readonly RuleInPlay[], t: Texts): string[] =>
  rules.flatMap(({ parts }) => (parts.shortRest ? [parts.shortRest.line(ruleTexts(parts.rule, t))] : []));

/** What a short rest changes besides its own. */
export const shortRestEdits = (rules: readonly RuleInPlay[], fields: FieldViews): RestEdits[] =>
  rules.flatMap(({ parts }) => (parts.shortRest ? [parts.shortRest.edits(fields)] : []));
