import { describe, expect, it } from 'vitest';
import { privacyUrl } from './privacy.ts';

describe('privacyUrl', () => {
  it('is empty when the build names no policy', () => {
    expect(privacyUrl('en', '', '')).toBe('');
    expect(privacyUrl('de', '', 'https://example.org/de/privacy')).toBe('');
  });

  it('uses the one address for both languages', () => {
    expect(privacyUrl('en', 'https://example.org/privacy', '')).toBe('https://example.org/privacy');
    expect(privacyUrl('de', 'https://example.org/privacy', '')).toBe('https://example.org/privacy');
  });

  it('uses the German address on a German page, when there is one', () => {
    const en = 'https://example.org/privacy';
    const de = 'https://example.org/de/privacy';
    expect(privacyUrl('en', en, de)).toBe(en);
    expect(privacyUrl('de', en, de)).toBe(de);
  });
});
