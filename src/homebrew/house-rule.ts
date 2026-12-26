// What a house rule is to the rest of the app: a name its switch is stored under, its texts in both languages, and what it
// remembers for each character, if anything. How to add one: docs/house-rules.md.
import type { Lang, Texts } from '../i18n.ts';

/** What every rule says in the Homebrew rules window. A rule adds the texts of its own cards and buttons. */
export interface RuleTexts {
  title: string;
  line: string;
}

/** What a rule remembers for each character. It is saved with the character, in backups and over sync too, never in the PDF. */
export interface RuleValue<Name extends string, Value> {
  /** The name in the character's entry. Renaming it loses what everybody has. */
  name: Name;
  /** Makes a valid value of whatever is stored: nothing yet, or an old or hand-edited backup. */
  read: (stored: unknown) => Value;
}

export interface HouseRule<
  Key extends string = string,
  Own extends RuleTexts = RuleTexts,
  Name extends string = string,
  Value = unknown,
> {
  /** The name in the browser's storage (switches.svelte.ts). Renaming one switches the rule off for everybody. */
  key: Key;
  texts: Record<Lang, Own>;
  value?: RuleValue<Name, Value>;
}

/** Describes a rule. German has to have the same texts as English: a missing or an extra one is a type error. */
export const houseRule = <
  const Key extends string,
  Own extends { [Text in keyof Own]: string } & RuleTexts,
  const Name extends string = never,
  Value = undefined,
>(rule: {
  key: Key;
  texts: { en: Own; de: NoInfer<Own> };
  value?: RuleValue<Name, Value>;
}): HouseRule<Key, Own, Name, Value> => rule;

/**
 * A rule's texts in the language on screen. Both languages of a rule load with the app, unlike src/texts: they are a
 * few lines, and a rule stays one folder.
 */
export const ruleTexts = <Own extends RuleTexts>(rule: HouseRule<string, Own>, t: Pick<Texts, 'locale'>): Own =>
  rule.texts[t.locale === 'de' ? 'de' : 'en'];
