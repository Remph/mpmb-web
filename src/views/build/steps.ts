/**
 * The Build screen's steps, in order. "Skills & languages" comes after the scores: class, species and
 * background all give skills and languages. "Armour & weapons" is a Build step rather than an edit in the
 * Combat tab. "Spells" comes after Choices: feats and features chosen there add spell sources.
 */
export const BUILD_STEPS = [
  'class',
  'species',
  'background',
  'abilities',
  'skills',
  'feats',
  'gear',
  'choices',
  'spells',
  'modifiers',
] as const;
export type BuildStep = (typeof BUILD_STEPS)[number];
