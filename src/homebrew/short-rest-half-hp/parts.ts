// What the rule adds to a short rest.
import { ruleParts } from '../rule-parts.ts';
import { halfHpBack } from './half-hp.ts';
import { shortRestHalfHp } from './rule.ts';

export const shortRestHalfHpParts = ruleParts(shortRestHalfHp, {
  shortRest: { line: (own) => own.restLine, edits: halfHpBack },
});
