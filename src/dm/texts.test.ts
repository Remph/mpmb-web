import { describe, expect, it } from 'vitest';
import { languages } from '../i18n.ts';
import { dmTexts } from './texts.ts';

describe('the game master texts', () => {
  it('have the same keys and no empty text in every language', () => {
    const keys = Object.keys(dmTexts.en).sort();
    for (const lang of languages) {
      expect(Object.keys(dmTexts[lang]).sort()).toEqual(keys);
      for (const text of Object.values(dmTexts[lang])) expect(text.trim()).not.toBe('');
    }
  });
});
