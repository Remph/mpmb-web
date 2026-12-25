// What a house rule is to the rest of the app: a name its switch is stored under, and its texts in both languages.
// How to add one: docs/house-rules.md.
import type { Lang, Texts } from '../i18n.ts';

/** What every rule says in the Homebrew rules window. A rule adds the texts of its own cards and buttons. */
export interface RuleTexts {
  title: string;
  line: string;
}

export interface HouseRule<Key extends string = string, Own extends RuleTexts = RuleTexts> {
  /** The name in the browser's storage (switches.svelte.ts). Renaming one switches the rule off for everybody. */
  key: Key;
  texts: Record<Lang, Own>;
}

/** Describes a rule. German has to have the same texts as English: a missing or an extra one is a type error. */
export const houseRule = <const Key extends string, Own extends { [Name in keyof Own]: string } & RuleTexts>(rule: {
  key: Key;
  texts: { en: Own; de: NoInfer<Own> };
}): HouseRule<Key, Own> => rule;

/**
 * A rule's texts in the language on screen. Both languages of a rule load with the app, unlike src/texts: they are a
 * few lines, and a rule stays one folder.
 */
export const ruleTexts = <Own extends RuleTexts>(rule: HouseRule<string, Own>, t: Pick<Texts, 'locale'>): Own =>
  rule.texts[t.locale === 'de' ? 'de' : 'en'];
