import { describe, expect, it } from 'vitest';
import { MINUS, signed, signedText } from './signed.ts';

describe('signed', () => {
  it('writes a plus, the real minus sign, and +0', () => {
    expect(signed(3)).toBe('+3');
    expect(signed(-1)).toBe(`${MINUS}1`);
    expect(signed(-1)).not.toContain('-');
    expect(signed(0)).toBe('+0');
    expect(signed(1000)).toBe('+1000');
  });

  it('writes 0 the way the place asks, and decimals in the locale', () => {
    expect(signed(0, { zero: '0' })).toBe('0');
    expect(signed(-1.5, { locale: 'de' })).toBe(`${MINUS}1,5`);
    expect(signed(1.5, { locale: 'en' })).toBe('+1.5');
  });
});

describe('signedText', () => {
  it('signs a typed number and leaves the rest', () => {
    expect(signedText('2')).toBe('+2');
    expect(signedText('-2')).toBe(`${MINUS}2`);
    expect(signedText('+1d4')).toBe('+1d4');
    expect(signedText('Cha')).toBe('Cha');
    expect(signedText('-Cha')).toBe('-Cha');
  });
});
