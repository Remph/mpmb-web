// An effect (effects.ts) in the page's words: its name, and the line that says what it changes while it is on.
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import { signed } from '../signed.ts';
import type { FieldViews } from '../worker/views.ts';
import { ARROW } from './edge.ts';
import type { Edge } from './edge.ts';
import { speedChange, speedUnit } from './effects.ts';
import type { Effect } from './effects.ts';

/** The quick change in the page's language, whatever language it was made in. */
export const effectName = (effect: Effect, t: Texts): string => (effect.quick ? t.quickChange : effect.name);

/** "Rage: AC +2, weapon attacks use Str" for the effects that are on. */
export function effectSummary(effect: Effect, fields: FieldViews, t: Texts): string {
  // The AC bonus in the page's language ("+INT+1"), not MPMB's field text ("Int+1").
  const ability = effect.acAbility ? `+${t[`short${effect.acAbility}`]}` : '';
  const n = effect.acNumber;
  const bonus = `${ability}${n ? signed(n) : ''}`;
  const unit = speedUnit(fields);
  const mark = (e: Edge): string => (e ? `${ARROW[e]} ${e === 'adv' ? t.advantage : t.disadvantage}` : '');
  const parts = [
    effect.hit ? fill(t.effectHitPart, { bonus: signed(effect.hit) }) : '',
    effect.damage ? fill(t.effectDamagePart, { bonus: signed(effect.damage) }) : '',
    bonus ? fill(t.effectAcPart, { bonus }) : '',
    effect.weaponAbility ? fill(t.effectWeaponPart, { ability: t[`short${effect.weaponAbility}`] }) : '',
    effect.speed
      ? fill(t.effectSpeedPart, { speed: `${signed(speedChange(effect.speed, unit), { locale: t.locale })} ${unit}` })
      : '',
    effect.skill ? fill(t.effectSkillPart, { skill: t[`skill${effect.skill}`] }) : '',
    effect.against ? fill(t.effectAgainstPart, { edge: mark(effect.against) }) : '',
    effect.attackEdge ? fill(t.effectAttackEdgePart, { edge: mark(effect.attackEdge) }) : '',
  ].filter(Boolean);
  return fill(t.effectSummary, { name: effectName(effect, t), changes: parts.join(', ') || t.effectNoChanges });
}
