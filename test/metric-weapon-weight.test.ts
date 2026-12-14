// MPMB's ApplyWeapon converted a weapon's weight from pounds to kilograms again each time it recalculated an attack
// row, so on a metric sheet every recalculation halved it (src/engine/upstream-fixes.ts). Recalculations run on
// every import (sheet update, other sheet types) and on level changes, so weights shrank without anyone touching them.
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { UPSTREAM_FIXES } from '../src/engine/upstream-fixes.ts';
import type { DialogAnswer } from './hosts.ts';
import { openSheet } from './characters.ts';
import { ScriptedHost } from './hosts.ts';
import { keptFolder } from './kept-sheet.ts';

const UNITS_DIALOG = 'SET UNIT SYSTEM AND DECIMAL SEPARATOR';
const WEIGHT = 'BlueText.Attack.1.Weight';

function sheet(units: 'imperial' | 'metric' | 'metric comma') {
  const answer: DialogAnswer = {
    steps: [{ set: { SyIm: false, SyMe: true, DeDo: units !== 'metric comma', DeCo: units === 'metric comma' } }],
  };
  const engine = openSheet(undefined, new ScriptedHost({ dialogs: { [UNITS_DIALOG]: answer } }));
  if (units !== 'imperial') engine.clickBookmark(['Functions', 'Unit System']);
  const weight = () => String(engine.values()[WEIGHT]);
  return { engine, weight };
}

describe('a weapon’s weight on a metric sheet', () => {
  test('stays through recalculations and level changes', () => {
    const { engine, weight } = sheet('metric');
    engine.edit('Attack.1.Weapon Selection', 'Halberd');
    expect(weight()).toBe('3');
    engine.evaluate('ReCalcWeapons(false)');
    engine.evaluate('ReCalcWeapons(false, true)');
    expect(weight()).toBe('3');
    engine.edit('Character Level', '5');
    expect(weight()).toBe('3');
    expect(engine.stats.errors).toEqual([]);
  });

  test('keeps a weight typed in', () => {
    const { engine, weight } = sheet('metric');
    engine.edit('Attack.1.Weapon Selection', 'Halberd');
    engine.edit(WEIGHT, '2.5');
    engine.evaluate('ReCalcWeapons(false)');
    expect(weight()).toBe('2.5');
  });

  test('keeps its value with the decimal comma', () => {
    const { engine } = sheet('metric comma');
    engine.edit('Attack.1.Weapon Selection', 'Light Crossbow');
    const before = engine.values()[WEIGHT];
    expect(String(before)).toMatch(/^2[.,]5$/);
    engine.evaluate('ReCalcWeapons(false)');
    expect(engine.values()[WEIGHT]).toBe(before);
    expect(engine.stats.errors).toEqual([]);
  });

  test('a new weapon still gets its weight in kilograms, and imperial in pounds', () => {
    const metric = sheet('metric');
    metric.engine.edit('Attack.1.Weapon Selection', 'Longsword');
    expect(metric.weight()).toBe('1.5');
    const imperial = sheet('imperial');
    imperial.engine.edit('Attack.1.Weapon Selection', 'Halberd');
    imperial.engine.evaluate('ReCalcWeapons(false)');
    expect(imperial.weight()).toBe('6');
  });
});

// The fix rewrites ApplyWeapon's text and quietly does nothing once that text is gone. Characters still saved on the
// kept older sheet open with its own scripts, so the faulty line must match there too, not only in vendor/mpmb/.
test.each([
  ['current', new URL('../vendor/mpmb/_functions/Functions2.js', import.meta.url)],
  ['kept', new URL('_functions/Functions2.js', keptFolder)],
])('the weight fix finds its line in the %s scripts', (_, file) => {
  const source = fs.readFileSync(file, 'utf8');
  const edit = UPSTREAM_FIXES.find((fix) => fix.name === 'ApplyWeapon')?.edits[0];
  expect(source.match(edit!.find)).toHaveLength(1);
});
