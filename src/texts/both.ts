// Both languages at once, for the tests that compare them or read one by name. The app itself never imports this:
// it loads only the language on screen (src/i18n.ts, loadTexts).
import { de } from './de.ts';
import { en } from './en.ts';

export const ui = { de, en };
