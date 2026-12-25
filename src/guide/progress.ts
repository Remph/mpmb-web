// When a guide step counts as done: its dot on the trail is full, and its Next button is filled (the one main action)
// instead of outlined while the step's own button still waits.
import { backgroundBonusOf, backgroundDone, totalsOf } from '../build/abilities.ts';
import { freeDone } from '../homebrew/background-anywhere/bonus.ts';
import type { BuilderInfo } from '../engine/builder.ts';
import type { Books, GuideStep } from './guide.ts';

/** Strength … Charisma, by their place. */
const ABILITY_COUNT = 6;
const ALL_ABILITIES = Array.from({ length: ABILITY_COUNT }, (_, i) => i);

/**
 * The abilities the background's +2 and +1 may go to: the three it names, or all six with the house rule
 * "background boosts anywhere" or a background whose abilities MPMB can't read (as on the Ability scores step).
 */
export function backgroundAbilities(info: BuilderInfo, anywhere: boolean): number[] {
  const background = info.origins.backgrounds.filter((b) => b.key === info.origins.background.key)[0];
  return !anywhere && background?.abilities.length ? background.abilities : ALL_ABILITIES;
}

/**
 * The scores are done: base scores other than all 8s, the background's bonus given out (when there is a
 * background), and the totals on the sheet (none waiting for MPMB's dialog).
 */
export function scoresDone(info: BuilderInfo, anywhere: boolean): boolean {
  const { columns, ongoing, totals } = info.scores;
  const column = (type: string) => columns.filter((c) => c.type === type)[0]?.scores;
  const base = column('base');
  if (!base || base.every((n) => n === base[0])) return false;
  const onSheet = totalsOf(columns, ongoing).every((n, i) => n === totals[i]);
  const background = column('background');
  if (!info.origins.background.key || !background) return onSheet;
  const allowed = backgroundAbilities(info, anywhere);
  const given = anywhere ? freeDone(background) : backgroundDone(backgroundBonusOf(background, allowed));
  return onSheet && given;
}

/** What the guide reads to tell whether a step is done. */
export interface Facts {
  books: Books | null;
  /** Add-on script files on the sheet (and the pasted code). */
  scripts: number;
  classChosen: boolean;
  species: boolean;
  background: boolean;
  scores: boolean;
  skillsOpen: number;
  choicesOpen: number;
  /** Armour or a weapon on the sheet. */
  gear: boolean;
  /** Spells on the spell sheet, and no picks of the Spells step waiting for "Update spell sheet". */
  spells: boolean;
}

export function stepDone(step: GuideStep, facts: Facts): boolean {
  const done: Record<GuideStep, boolean> = {
    scripts: facts.books === 'free' || (facts.books === 'scripts' && facts.scripts > 0),
    class: facts.classChosen,
    species: facts.species,
    background: facts.background,
    abilities: facts.scores,
    // Skills and choices come with the class (and background): a blank sheet has none open only because none came yet.
    skills: facts.classChosen && facts.skillsOpen === 0,
    // A feat is optional to change: the level's Ability Score Improvement is already there.
    feats: true,
    choices: facts.classChosen && facts.choicesOpen === 0,
    gear: facts.gear,
    spells: facts.spells,
    ready: true,
  };
  return done[step];
}
