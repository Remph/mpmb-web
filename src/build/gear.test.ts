/* eslint-disable ts-patterns/no-magic-numbers -- AC, weights and rows are the test data */
// The "Armour & weapons" step on the reference characters: MPMB's lists as the step reads them, and what
// writing into MPMB's own armour, shield and attack fields does there.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { KEPT_VERSIONS, keptFolder } from '../../test/kept-sheet.ts';
import { BUILDER_INFO_SCRIPT, readBuilderInfo } from '../engine/builder.ts';
import { diffCharacter } from '../engine/sheet-data.ts';
import { blankSheet, characterSheet } from '../engine/sheet.ts';
import { UPSTREAM_FIXES } from '../engine/upstream-fixes.ts';
import { viewsOf } from '../worker/views.ts';
import {
  ARMOUR_FIELD,
  SHIELD_FIELD,
  armourNamed,
  damageText,
  readShield,
  SHIELD_AC_FIELD,
  shieldBonus,
  shieldEdits,
  shieldNamed,
  splitMagic,
  takesMagic,
  trainedWith,
  weaponField,
  weaponNamed,
  weaponRows,
  weightText,
  withMagic,
} from './gear.ts';
import { readProficiencies } from './proficiencies.ts';

const paladin = () => openSheet(referenceSheet('paladin8-warlock2'));
const gearOf = (engine = paladin()) => readBuilderInfo(engine.evaluate(BUILDER_INFO_SCRIPT)).gear;

describe("MPMB's armour and weapon lists", () => {
  it("reads the armour drop-down with ArmourList's numbers, in the sheet's unit", () => {
    const gear = gearOf();
    expect(gear.massUnit).toBe('kg');
    // The paladin's magic item adds its armour at the top of MPMB's list.
    expect(gear.armour[0]).toMatchObject({ name: 'Adamantine Plate', group: 'own', ac: 18, type: 'heavy' });
    expect(armourNamed(gear, 'Chain Mail')).toEqual({
      name: 'Chain Mail',
      group: 'heavy',
      type: 'heavy',
      ac: 16,
      dex: 'none',
      stealth: true,
      strength: 13,
      weight: 27.5,
    });
    expect(armourNamed(gear, 'Breastplate')).toMatchObject({ group: 'medium', dex: 'max2', stealth: false });
    expect(armourNamed(gear, 'Unarmored')).toMatchObject({ group: 'none', ac: 10, dex: 'all' });
  });

  it('reads the weapons with damage, range in metres, properties and mastery', () => {
    const gear = gearOf();
    expect(gear.weapons[0]).toMatchObject({ name: '+2 Halberd', group: 'own' });
    expect(weaponNamed(gear, 'Dagger')).toEqual({
      name: 'Dagger',
      group: 'simple-melee',
      type: 'Simple',
      damage: [1, 4, 'piercing'],
      range: 'Melee, 6/18 m',
      properties: 'Finesse, Light, Thrown',
      mastery: 'Nick',
      weight: 0.5,
    });
    expect(weaponNamed(gear, 'Longbow')).toMatchObject({ group: 'martial-ranged', range: '45/180 m' });
    expect(weaponNamed(gear, 'Fire Bolt')).toMatchObject({ group: 'spell', damage: ['C', 10, 'fire'] });
    expect(weaponNamed(gear, 'Net')?.group).toBe('gear');
    // MPMB's alternative spellings are the same weapons, so the step leaves them out.
    expect(gear.weapons.map((w) => w.name)).not.toContain('Sword, Long');
  });

  it('a blank sheet in pounds has no entries of its own', () => {
    const gear = gearOf(openSheet());
    expect(gear.massUnit).toBe('lb');
    expect(gear.armour.some((a) => a.group === 'own')).toBe(false);
    expect(armourNamed(gear, 'Plate')?.weight).toBe(65);
    expect(weaponNamed(gear, 'Longbow')?.range).toBe('150/600 ft');
  });

  it('finds a weapon behind its magic bonus', () => {
    expect(weaponNamed(gearOf(), '+1 Longsword')?.name).toBe('Longsword');
  });

  it('splits a magic bonus off the name, for the list to start at it', () => {
    expect(splitMagic('+1 Longsword')).toEqual({ name: 'Longsword', bonus: 1 });
    expect(splitMagic(' Longsword ')).toEqual({ name: 'Longsword', bonus: 0 });
    expect(splitMagic('+1')).toEqual({ name: '+1', bonus: 0 });
  });

  it('only weapons from the lists take a magic bonus', () => {
    const gear = gearOf();
    expect(takesMagic(weaponNamed(gear, 'Longsword')!)).toBe(true);
    expect(takesMagic(weaponNamed(gear, 'Fire Bolt')!)).toBe(false);
    expect(takesMagic(weaponNamed(gear, 'Unarmed Strike (DC)')!)).toBe(false);
    expect(takesMagic(weaponNamed(gear, '+2 Halberd')!)).toBe(false);
    expect(takesMagic(armourNamed(gear, 'Plate')!)).toBe(false);
  });
});

describe('writing armour, shield and weapons', () => {
  it("armour through MPMB's field sets the armour class", () => {
    const engine = openSheet();
    engine.edit(ARMOUR_FIELD, 'Chain Mail');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('16');
  });

  it('a shield adds 2, a +1 shield 3, and none takes it off again', () => {
    const engine = openSheet();
    const wear = (name: string) => shieldEdits(name, null).forEach(({ edit, text }) => engine.edit(edit, text));
    engine.edit(ARMOUR_FIELD, 'Chain Mail');
    wear('Shield');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('18');
    expect(readShield(viewsOf(engine.doc))).toBe('Shield');
    wear('+1 Shield');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('19');
    expect(readShield(viewsOf(engine.doc))).toBe('+1 Shield');
    wear('');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('16');
    expect(readShield(viewsOf(engine.doc))).toBe('');
  });

  it('reads a plain shield with its bonus in front, and any other name as it is', () => {
    const fields = viewsOf(openSheet().doc);
    const read = (value: string) => readShield({ ...fields, [SHIELD_FIELD]: { ...fields[SHIELD_FIELD]!, value } });
    expect(read('Shield +2')).toBe('+2 Shield');
    expect(read('+2 Shield')).toBe('+2 Shield');
    expect(read('shield')).toBe('Shield');
    expect(read('Spellguard Shield')).toBe('Spellguard Shield');
    expect(read('Shield of Faith')).toBe('Shield of Faith');
  });

  it('a weapon in a free row gets to hit and damage from MPMB', () => {
    const engine = paladin();
    expect(weaponRows(viewsOf(engine.doc))).toEqual([1, 2, 3, 4, 5, 6]);
    engine.edit(weaponField(3), withMagic('Longsword', 1));
    const fields = viewsOf(engine.doc);
    // Strength 14 (+2), proficiency +4 at level 10, and the +1.
    expect(fields['Attack.3.To Hit']?.value).toBe('+7');
    expect(fields['Attack.3.Damage']?.value).toBe('1d8+3');
    engine.edit(weaponField(3), '');
    expect(viewsOf(engine.doc)['Attack.3.To Hit']?.value).toBe('');
  });
});

describe('texts and training', () => {
  it('damage texts', () => {
    expect(damageText([1, 8, 'slashing'])).toBe('1d8 slashing');
    expect(damageText([2, 6, 'slashing'])).toBe('2d6 slashing');
    expect(damageText(['C', 10, 'fire'])).toBe('1d10 fire');
    expect(damageText(['C×1', 10, 'force'])).toBe('1d10 force');
    expect(damageText(['+B', 6, 'radiant'])).toBe('+1d6 radiant');
    expect(damageText([1, '', 'bludgeoning'])).toBe('1 bludgeoning');
    expect(damageText(['Dex save', '', 'Restrained'])).toBe('Dex save · Restrained');
    expect(damageText(['', '', ''])).toBe('');
  });

  it('weights', () => {
    expect(weightText(27.5, 'kg')).toBe('27.5 kg');
    expect(weightText(0.13, 'kg')).toBe('0.13 kg');
    expect(weightText(27.5, 'kg', 'de')).toBe('27,5 kg');
    expect(weightText(0, 'kg')).toBe('');
    expect(weightText(null, 'lb')).toBe('');
  });

  it('training from the first class, and single weapons by name', () => {
    const engine = openSheet();
    engine.click('Proficiency Weapon Simple');
    engine.edit('Proficiency Weapon Other Description', 'Longswords, Rapiers');
    const gear = gearOf(engine);
    const prof = readProficiencies(viewsOf(engine.doc));
    expect(trainedWith(weaponNamed(gear, 'Dagger')!, prof)).toBe(true);
    expect(trainedWith(weaponNamed(gear, 'Rapier')!, prof)).toBe(true);
    expect(trainedWith(weaponNamed(gear, 'Greataxe')!, prof)).toBe(false);
    expect(trainedWith(weaponNamed(gear, 'Fire Bolt')!, prof)).toBe(null);
    expect(trainedWith(armourNamed(gear, 'Plate')!, prof)).toBe(false);
    expect(trainedWith(armourNamed(gear, 'Unarmored')!, prof)).toBe(null);
  });

  it("rogues and monks are trained with martial weapons by their properties, as MPMB's attack rows say", () => {
    // MPMB writes "Finesse/Light Martial Weapons" (Rogue) and "Light Martial Weapons" (Monk) on the
    // "other weapons" line and gives the proficiency in its attack scripts; the step's mark must agree.
    const cases = [
      ['Rogue 1', { Rapier: true, Shortsword: true, 'Hand Crossbow': true, Longsword: false, Whip: true }],
      ['Monk 1', { Rapier: false, Shortsword: true, Scimitar: true, Longsword: false }],
    ] as const;
    for (const [cls, expected] of cases) {
      const engine = openSheet();
      engine.edit('Class and Levels', cls);
      const gear = gearOf(engine);
      const prof = readProficiencies(viewsOf(engine.doc));
      for (const [name, trained] of Object.entries(expected)) {
        expect(trainedWith(weaponNamed(gear, name)!, prof), `${cls}: ${name}`).toBe(trained);
        engine.edit(weaponField(1), name);
        expect(viewsOf(engine.doc)['Attack.1.Proficiency']?.value, `${cls}: MPMB's ${name}`).toBe(
          trained ? 'True' : 'Off',
        );
      }
    }
  });
});

describe("the magic items' shields", () => {
  const ITEM = 'Extra.Magic Item ';
  /** A +2 shield and a Spellguard Shield (+0) carried; MPMB keeps the one with the higher AC on. */
  function twoShields() {
    const engine = openSheet();
    engine.edit(ARMOUR_FIELD, 'Chain Mail');
    engine.edit(`${ITEM}1`, 'Shield, +1, +2, or +3 (+2 Shield)');
    engine.edit(`${ITEM}2`, 'Spellguard Shield');
    return engine;
  }

  it('are listed with the item they come from, and the weaker one can go on', () => {
    const engine = twoShields();
    expect(readShield(viewsOf(engine.doc))).toBe('+2 Shield');
    const { shields } = gearOf(engine);
    expect(shields).toEqual([
      { name: '+2 Shield', item: 'Shield, +1, +2, or +3 (+2 Shield)', ac: null, weight: null },
      { name: 'Spellguard Shield', item: 'Spellguard Shield', ac: null, weight: 6 },
    ]);
    expect(shields.map(shieldBonus)).toEqual([4, 2]);
    shieldEdits('Spellguard Shield', shields[1]!).forEach(({ edit, text }) => engine.edit(edit, text));
    expect(readShield(viewsOf(engine.doc))).toBe('Spellguard Shield');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('18');
  });

  it("keep an item's own AC and weight", () => {
    const engine = openSheet();
    engine.edit(ARMOUR_FIELD, 'Chain Mail');
    engine.edit(`${ITEM}1`, 'Shield of the Cavalier');
    const [cavalier] = gearOf(engine).shields;
    expect(cavalier).toMatchObject({ ac: 4, weight: 6 });
    shieldEdits('', null).forEach(({ edit, text }) => engine.edit(edit, text));
    expect(viewsOf(engine.doc)['AC']?.value).toBe('16');
    shieldEdits(cavalier!.name, cavalier!).forEach(({ edit, text }) => engine.edit(edit, text));
    expect(viewsOf(engine.doc)[SHIELD_AC_FIELD]?.value).toBe('4');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('20');
  });

  it("weigh what their item weighs, in the sheet's unit", () => {
    const engine = paladin();
    engine.evaluate('MagicItemsList["spellguard shield"].weight = 2');
    engine.edit(`${ITEM}5`, 'Spellguard Shield');
    const [spellguard] = gearOf(engine).shields;
    expect(spellguard).toMatchObject({ name: 'Spellguard Shield', weight: 1 });
    shieldEdits(spellguard!.name, spellguard!).forEach(({ edit, text }) => engine.edit(edit, text));
    expect(viewsOf(engine.doc)['AC Shield Weight']?.value).toBe('1');
  });

  it("lend their numbers to a name typed in small letters, but not to one with a bonus of the player's own", () => {
    const engine = openSheet();
    engine.edit(`${ITEM}1`, 'Shield of the Cavalier');
    const gear = gearOf(engine);
    expect(shieldNamed(gear, ' shield of the cavalier')?.ac).toBe(4);
    expect(shieldNamed(gear, '+3 Shield of the Cavalier')).toBeNull();
  });

  it('come off with their item, also after the character was closed and opened again', () => {
    const before = openSheet();
    before.edit(ARMOUR_FIELD, 'Chain Mail');
    before.edit(`${ITEM}1`, 'Spellguard Shield');
    const engine = openSheet(characterSheet(diffCharacter(blankSheet(), before.snapshot())));
    expect(readShield(viewsOf(engine.doc))).toBe('Spellguard Shield');
    engine.edit(`${ITEM}1`, '');
    expect(readShield(viewsOf(engine.doc))).toBe('');
    expect(viewsOf(engine.doc)['AC']?.value).toBe('16');
  });

  // The fix rewrites MPMB's line and quietly does nothing once that text is gone; characters on a kept older
  // sheet run its scripts.
  it.each([
    ['current', new URL('../../vendor/mpmb/_functions/Functions3.js', import.meta.url)],
    ...KEPT_VERSIONS.map((kept): [string, URL] => [kept, new URL('_functions/Functions3.js', keptFolder(kept))]),
  ])('the fix for that finds its line in the %s scripts', (_, file) => {
    const edit = UPSTREAM_FIXES.find((fix) => fix.name === 'processAddShield')?.edits[0];
    expect(fs.readFileSync(file, 'utf8').match(edit!.find)).toHaveLength(1);
  });
});
