import { describe, expect, it } from 'vitest';
import { ui } from '../texts/both.ts';
import { lifestyleText, recoveryText, schoolName, spellLevelName } from './labels.ts';

describe('labels', () => {
  it("names MPMB's usual recovery texts in the page's language and keeps any other", () => {
    expect(recoveryText('long rest', ui.en)).toBe(ui.en.recoveryLong);
    expect(recoveryText('SR', ui.de)).toBe(ui.de.recoveryShort);
    expect(recoveryText('Dawn', ui.en)).toBe(ui.en.recoveryDawn);
    expect(recoveryText('7 days', ui.de)).toBe('7 days');
  });

  it('names spell levels, with cantrips for level 0', () => {
    expect(spellLevelName(0, ui.en)).toBe('Cantrips');
    expect(spellLevelName(3, ui.en)).toBe('Level 3');
    expect(spellLevelName(3, ui.de)).toBe('3. Grad');
  });

  it("names the schools of magic in the page's language and keeps an add-on script's own", () => {
    expect(schoolName('Evocation', ui.de)).toBe('Hervorrufung');
    expect(schoolName('Evocation', ui.en)).toBe('Evocation');
    expect(schoolName('Psionics', ui.de)).toBe('Psionics');
  });
});

describe('lifestyleText', () => {
  it("writes MPMB's lifestyles and coins in the page's language", () => {
    expect(lifestyleText('comfortable', '2 gp', ui.de)).toBe('Lebensstil: bequem (2 GM pro Tag)');
    expect(lifestyleText(' Aristocratic', '10 gp min.', ui.de)).toBe('Lebensstil: aristokratisch (10 GM min. pro Tag)');
    expect(lifestyleText('Comfortable', '2 gp', ui.en)).toBe('Lifestyle: comfortable (2 gp a day)');
  });

  it('keeps what the player typed', () => {
    expect(lifestyleText('Ship cabin', '3 sp', ui.de)).toBe('Lebensstil: Ship cabin (3 SM pro Tag)');
    expect(lifestyleText('poor', '', ui.de)).toBe('Lebensstil: arm');
    expect(lifestyleText('gpx', '', ui.en)).toBe('Lifestyle: gpx');
  });
});
