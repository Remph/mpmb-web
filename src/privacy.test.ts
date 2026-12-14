import { describe, expect, it } from 'vitest';
import { privacyUrl } from './privacy.ts';

describe('privacyUrl', () => {
  it("points at remph.de's policy in the page's language", () => {
    expect(privacyUrl('en', '')).toBe('https://remph.de/privacy');
    expect(privacyUrl('de', '')).toBe('https://remph.de/de/privacy');
  });

  it("uses a self-hosted copy's own address for both languages", () => {
    expect(privacyUrl('en', 'https://example.org/privacy')).toBe('https://example.org/privacy');
    expect(privacyUrl('de', 'https://example.org/privacy')).toBe('https://example.org/privacy');
  });
});
