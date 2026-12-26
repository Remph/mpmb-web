// Every house rule, in the order the Homebrew rules window lists them. Each has a folder here with its texts and what
// belongs to it alone. How to add one: docs/house-rules.md.
import type { HouseRule, RuleTexts } from './house-rule.ts';
import { backgroundAnywhere } from './background-anywhere/rule.ts';
import { doubleEdge } from './double-edge/rule.ts';
import { noAmmo } from './no-ammo/rule.ts';
import { shortRestHalfHp } from './short-rest-half-hp/rule.ts';
import { ultCharges } from './ult-charges/rule.ts';

export const HOUSE_RULES = [ultCharges, noAmmo, shortRestHalfHp, backgroundAnywhere, doubleEdge] as const;

type Rule = (typeof HOUSE_RULES)[number];

export type HomebrewKey = Rule['key'];

type NameOf<One> = One extends HouseRule<string, RuleTexts, infer Name> ? Name : never;
type ValueOf<One> = One extends HouseRule<string, RuleTexts, string, infer Value> ? Value : never;

/** What the rules remember for a character, by the name each gave it. Part of the character's entry (src/store/characters.ts). */
export type RuleValues = { [One in Rule as NameOf<One>]?: ValueOf<One> };

/** A plain copy of what the rules remember, everything else left out (the page's values can be reactive proxies). */
export const copyRuleValues = (kept: RuleValues): RuleValues =>
  Object.fromEntries(
    HOUSE_RULES.flatMap(({ value }: HouseRule) => {
      const stored = value && kept[value.name as keyof RuleValues];
      return stored == null ? [] : [[value?.name, JSON.parse(JSON.stringify(stored))]];
    }),
  ) as RuleValues;
