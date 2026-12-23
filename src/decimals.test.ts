import { describe, expect, it } from 'vitest';
import { localMeasures, localNumber, sheetMeasures } from './decimals.ts';

describe('localNumber', () => {
  it("writes a number box's decimals the language's way", () => {
    expect(localNumber('0.25', 'de')).toBe('0,25');
    expect(localNumber('0.125 kg', 'de')).toBe('0,125 kg');
    expect(localNumber('1', 'de')).toBe('1');
    expect(localNumber('', 'de')).toBe('');
  });

  it('leaves English as the sheet has it', () => {
    expect(localNumber('0.125', 'en')).toBe('0.125');
    expect(localNumber('0,25', 'en')).toBe('0,25');
  });
});

describe('localMeasures', () => {
  it('writes the decimals in a measure with a comma in German', () => {
    expect(localMeasures('5.45 kg', 'de')).toBe('5,45 kg');
    expect(localMeasures('1.20 kg', 'de')).toBe('1,20 kg');
    expect(localMeasures('10.5 m,\rFly 4.5 m', 'de')).toBe('10,5 m,\rFly 4,5 m');
    expect(localMeasures('Melee, 1.5/4.5 m', 'de')).toBe('Melee, 1,5/4,5 m');
    expect(localMeasures('S:4.5m con', 'de')).toBe('S:4,5m con');
    expect(localMeasures('Blindsight 4.5 m.', 'de')).toBe('Blindsight 4,5 m.');
  });

  it('turns the thousands sign too, so 1,250 lb is not read as 1.25', () => {
    expect(localMeasures('1,250 lb', 'de')).toBe('1.250 lb');
    expect(localMeasures('1,250.5 kg', 'de')).toBe('1.250,5 kg');
  });

  it('leaves what a sheet set to the decimal comma already wrote', () => {
    expect(localMeasures('5,45 kg', 'de')).toBe('5,45 kg');
    expect(localMeasures('1.250 kg', 'de')).toBe('1.250 kg');
    expect(localMeasures('1.250,5 kg', 'de')).toBe('1.250,5 kg');
    expect(localMeasures('0,125 kg', 'de')).toBe('0,125 kg');
  });

  it('leaves whole numbers, lists of them and versions', () => {
    expect(localMeasures('6/18 m', 'de')).toBe('6/18 m');
    expect(localMeasures('9 m, 18 m', 'de')).toBe('9 m, 18 m');
    expect(localMeasures('v24.2.1', 'de')).toBe('v24.2.1');
  });

  it('leaves English as the sheet has it', () => {
    expect(localMeasures('1,250.5 lb', 'en')).toBe('1,250.5 lb');
    expect(localMeasures('5,45 kg', 'en')).toBe('5,45 kg');
  });
});

describe('sheetMeasures', () => {
  it('turns a typed decimal comma back into the point the sheet keeps', () => {
    expect(sheetMeasures('10,5 m,\nFly 9 m', 'de', 'dot')).toBe('10.5 m,\nFly 9 m');
    expect(sheetMeasures('10.5 m', 'de', 'dot')).toBe('10.5 m');
  });

  it('keeps the comma on a sheet set to it, and in English', () => {
    expect(sheetMeasures('10,5 m', 'de', 'comma')).toBe('10,5 m');
    expect(sheetMeasures('10,5 m', 'en', 'dot')).toBe('10,5 m');
  });
});
