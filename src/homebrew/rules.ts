// Every house rule, in the order the Homebrew rules window lists them. Each has a folder here with its texts and what
// belongs to it alone. How to add one: docs/house-rules.md.
import { backgroundAnywhere } from './background-anywhere/rule.ts';
import { doubleEdge } from './double-edge/rule.ts';
import { noAmmo } from './no-ammo/rule.ts';
import { shortRestHalfHp } from './short-rest-half-hp/rule.ts';
import { ultCharges } from './ult-charges/rule.ts';

export const HOUSE_RULES = [ultCharges, noAmmo, shortRestHalfHp, backgroundAnywhere, doubleEdge] as const;

export type HomebrewKey = (typeof HOUSE_RULES)[number]['key'];
