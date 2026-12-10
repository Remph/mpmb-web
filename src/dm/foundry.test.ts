// Monsters from Foundry VTT's "Export Data" file (M19 PR 1.6): numbers worked out as the dnd5e system does, and the
// text's enrichers written out. Every creature here is invented (Mother Grist and her mill), in the shape of a
// dnd5e 6 actor.
/* eslint-disable ts-patterns/no-magic-numbers -- the invented creature's numbers */
import { describe, expect, it } from 'vitest';
import { bonusOf, crText, fromFoundry, proficiencyOf, readFoundry } from './foundry.ts';

const ability = (value: number, proficient = 0) => ({ value, proficient, bonuses: { check: '', save: '' } });

const claw = {
  _id: 'clawItem00000000',
  name: 'Claw',
  type: 'weapon',
  sort: 2,
  system: {
    description: { value: '<p>[[/attack extended]]. [[/damage average extended]].</p>' },
    damage: { base: { number: 2, denomination: 6, types: ['slashing'], bonus: '', custom: { enabled: false } } },
    range: { value: null, long: null, reach: null, units: 'ft' },
    properties: ['rch'],
    type: { value: 'natural' },
    activities: {
      a1: {
        _id: 'a1',
        type: 'attack',
        activation: { type: 'action' },
        attack: { ability: '', bonus: '', flat: false, type: { value: 'melee', classification: 'weapon' } },
        damage: {
          includeBase: true,
          parts: [{ number: 1, denomination: 6, bonus: '', types: ['necrotic'], custom: { enabled: false } }],
        },
      },
    },
  },
};

const rollingPin = {
  _id: 'pinItem000000000',
  name: 'Rolling Pin',
  type: 'weapon',
  sort: 3,
  system: {
    description: { value: '' },
    damage: { base: { number: 1, denomination: 4, types: ['bludgeoning'], bonus: '', custom: { enabled: false } } },
    range: { value: 20, long: 60, reach: null, units: 'ft' },
    properties: ['fin', 'thr'],
    activities: {
      b1: {
        _id: 'b1',
        type: 'attack',
        activation: { type: 'action' },
        attack: { ability: '', bonus: '', flat: false, type: { value: 'melee', classification: 'weapon' } },
        damage: { includeBase: true, parts: [] },
      },
    },
  },
};

const flourCloud = {
  _id: 'cloudItem0000000',
  name: 'Flour Cloud',
  type: 'feat',
  sort: 4,
  system: {
    description: {
      value:
        '<p><em>Constitution Saving Throw: </em>DC [[lookup @save.dc.value activity=c1]], each [[lookup @target.affects.type activity=c1]] in a [[lookup @target.template.size activity=c1]]-foot &amp;Reference[Emanation]{Emanation}.</p><p><em>Failure:</em> [[/damage average]] damage and the &amp;Reference[poisoned] condition.</p>',
    },
    uses: { max: '1', recovery: [{ period: 'recharge', formula: '5' }] },
    activities: {
      c1: {
        _id: 'c1',
        type: 'save',
        activation: { type: 'action' },
        save: { ability: ['con'], dc: { calculation: 'con', formula: '' } },
        target: { affects: { type: 'creature' }, template: { size: '15', type: 'radius' } },
        damage: { parts: [{ number: 3, denomination: 8, bonus: '', types: ['poison'], custom: { enabled: false } }] },
      },
    },
  },
};

const curdle = {
  _id: 'curdleItem000000',
  name: 'Curdle',
  type: 'feat',
  sort: 5,
  system: {
    description: {
      value:
        '<p>The [[lookup @name lowercase]]{monster} casts <em>@UUID[Compendium.dnd5e.spells24.Item.hex]</em> and asks for a [[/check ability=wis skill=prc dc=@attributes.spell.dc]]. It heals [[/healing 2d6 average]] and drops [[/award 25GP]] &ndash; once per [[/r 1d4cs4#rounds]] rounds.</p>',
    },
    uses: { max: '2', recovery: [{ period: 'day' }] },
    activities: { d1: { _id: 'd1', type: 'utility', activation: { type: 'bonus' } } },
  },
};

const shriek = {
  _id: 'shriekItem000000',
  name: 'Shriek',
  type: 'feat',
  sort: 6,
  system: {
    description: { value: '<p>Each enemy within 30 feet makes a [[/save ability=wis]] saving throw.</p>' },
    activities: {
      e1: {
        _id: 'e1',
        type: 'save',
        activation: { type: 'legendary', value: 2 },
        save: { ability: ['wis'], dc: { calculation: 'spellcasting' } },
      },
    },
  },
};

const multiattack = {
  _id: 'multiItem0000000',
  name: 'Multiattack',
  type: 'feat',
  sort: 9,
  system: {
    description: { value: '<p>She makes two [[/item Claw]] attacks or one with her [[/item .pinItem000000000]].</p>' },
    activities: { f1: { _id: 'f1', type: 'utility', activation: { type: 'action' } } },
  },
};

const hex = {
  _id: 'hexSpell00000000',
  name: 'Hex',
  type: 'spell',
  _stats: { compendiumSource: 'Compendium.dnd5e.spells24.Item.hex' },
  system: {},
};

const apron = {
  _id: 'apronItem0000000',
  name: 'Studded Apron',
  type: 'equipment',
  system: { equipped: true, type: { value: 'light' }, armor: { value: 12, dex: null } },
};
const lid = {
  _id: 'lidItem000000000',
  name: 'Pot Lid',
  type: 'equipment',
  system: { equipped: true, type: { value: 'shield' }, armor: { value: 2 } },
};

/** Mother Grist as Foundry would export her: CR 9 (proficiency +4). */
const grist = {
  _id: 'gristActor000000',
  name: 'Mother Grist',
  type: 'npc',
  system: {
    abilities: {
      str: ability(18),
      dex: ability(14),
      con: ability(18, 1),
      int: ability(13),
      wis: ability(16, 1),
      cha: ability(16),
    },
    skills: {
      prc: { ability: 'wis', value: 1 },
      ste: { ability: 'dex', value: 2 },
      ath: { ability: 'str', value: 0 },
    },
    attributes: {
      init: { ability: '', bonus: '@prof' },
      movement: { walk: '30', fly: '40', hover: true, units: null },
      senses: { ranges: { darkvision: 60 }, units: null, special: '' },
      spellcasting: 'wis',
      ac: { flat: null, calc: 'default' },
      hp: { value: 220, max: 220, formula: '21d10 + 84' },
    },
    details: { cr: 9, type: { value: 'fey', subtype: 'Hag', swarm: '', custom: '' } },
    resources: { legact: { max: 3 }, legres: { max: 0 } },
    traits: {
      size: 'lg',
      dr: { value: ['cold', 'necrotic'], custom: '' },
      di: { value: [], custom: '' },
      dv: { value: [], custom: '' },
      ci: { value: ['charmed', 'frightened'], custom: '' },
      languages: { value: ['common', 'sylvan'], custom: '', communication: { telepathy: { value: 60 } } },
    },
  },
  items: [multiattack, claw, rollingPin, flourCloud, curdle, shriek, hex, apron, lid],
};

const entry = (name: string) =>
  fromFoundry(grist, 'own:foundry-gristActor000000')
    ?.groups.flatMap((g) => g.entries)
    .find((e) => e.name.startsWith(name));

describe('the rules Foundry works out', () => {
  it('gives the proficiency bonus of a challenge rating', () => {
    expect([0, 0.25, 4, 5, 9, 17, 30].map(proficiencyOf)).toEqual([2, 2, 2, 3, 4, 6, 9]);
  });

  it('writes challenge ratings below 1 as fractions', () => {
    expect([0.125, 0.25, 0.5, 1, null].map(crText)).toEqual(['1/8', '1/4', '1/2', '1', '']);
  });

  it('reads small sums with the proficiency bonus and ability modifiers', () => {
    const context = { proficiency: 4, mods: { str: 4, dex: 2, con: 4, int: 1, wis: 3, cha: 3 } };
    expect(bonusOf('@prof * 2', context)).toBe(8);
    expect(bonusOf('2 + @abilities.dex.mod', context)).toBe(4);
    expect(bonusOf('-1', context)).toBe(-1);
    expect(bonusOf('1d4', context)).toBe(0);
    expect(bonusOf('', context)).toBe(0);
  });
});

describe('a monster from Foundry', () => {
  const monster = fromFoundry(grist, 'own:foundry-gristActor000000');

  it('has the numbers of its stat block', () => {
    expect(monster).toMatchObject({
      id: 'own:foundry-gristActor000000',
      source: 'own',
      name: 'Mother Grist',
      kind: 'Large Fey (Hag)',
      cr: '9',
      // A light apron (12 + Dex 2) and a pot lid (+2).
      ac: 16,
      hp: 220,
      hpDice: '21d10+84',
      speed: '30 ft, Fly 40 ft (hover)',
      // Dex +2 and the proficiency bonus.
      initiative: 6,
      scores: [18, 14, 18, 13, 16, 16],
      saves: [null, null, 8, null, 7, null],
      defences: { resist: 'Cold, Necrotic', never: 'charmed, frightened' },
    });
  });

  it('lists skills, senses and languages under the block', () => {
    expect(monster?.notes).toEqual([
      'Skills Perception +7, Stealth +10',
      'Senses Darkvision 60 ft; Passive Perception 17',
      'Languages Common, Sylvan, Telepathy 60 ft',
    ]);
  });

  it('puts each item in the box of how it is used, Multiattack first, with legendary actions a round', () => {
    expect(monster?.groups.map((g) => [g.kind, g.uses ?? null, g.entries.map((e) => e.name)])).toEqual([
      ['actions', null, ['Multiattack', 'Claw', 'Rolling Pin', 'Flour Cloud (Recharge 5–6)']],
      ['bonus', null, ['Curdle (2/Day)']],
      ['legendary', 3, ['Shriek (Costs 2 Actions)']],
    ]);
  });

  it('writes an attack out: to hit, reach from the Reach property, the weapon damage with Strength and extras', () => {
    expect(entry('Claw')?.text).toBe(
      'Melee Attack Roll: +8, reach 10 ft. *Hit:* 11 (2d6 + 4) Slashing damage plus 3 (1d6) Necrotic damage.',
    );
  });

  it('makes the text from the activities when the description is empty (finesse, thrown)', () => {
    expect(entry('Rolling Pin')?.text).toBe(
      'Melee Attack Roll: +8, reach 5 ft or range 20/60 ft. *Hit:* 6 (1d4 + 4) Bludgeoning damage.',
    );
  });

  it('works out a save from its activity, and the lookups of that activity', () => {
    expect(entry('Flour Cloud')?.text).toBe(
      '*Constitution Saving Throw:* DC 16, each creature in a 15-foot Emanation.\n*Failure:* 13 (3d8) Poison damage and the Poisoned condition.',
    );
  });

  it('writes out names, links, checks, healing, awards, rolls and characters', () => {
    expect(entry('Curdle')?.text).toBe(
      'The mother grist casts *Hex* and asks for a DC 15 Wisdom (Perception). It heals 7 (2d6) Hit Points and drops 25 GP – once per 1d4 rounds.',
    );
  });

  it('gives a plain save its DC from the spellcasting ability', () => {
    expect(entry('Shriek')?.text).toBe('Each enemy within 30 feet makes a DC 15 Wisdom saving throw.');
  });

  it('names items by their name or their id', () => {
    expect(entry('Multiattack')?.text).toBe('She makes two Claw attacks or one with her Rolling Pin.');
  });
});

describe('a file from Foundry', () => {
  it('reads one actor, or a list, and skips what is not a monster', () => {
    const hero = { _id: 'hero', name: 'Ana', type: 'character', system: {} };
    expect(readFoundry(JSON.stringify(grist))).toMatchObject({ monsters: [{ name: 'Mother Grist' }], skipped: 0 });
    expect(readFoundry(JSON.stringify([grist, hero]))).toMatchObject({ skipped: 1 });
  });

  it("keeps Foundry's id, so bringing the same actor in again replaces it", () => {
    const loaded = readFoundry(JSON.stringify(grist));
    expect(typeof loaded === 'string' ? null : loaded.monsters[0]?.id).toBe('own:foundry-gristActor000000');
  });

  it('says why a file brings nothing', () => {
    expect(readFoundry('not json')).toBe('notJson');
    expect(readFoundry('{"format":"mpmb-web-dm"}')).toBe('notFoundry');
  });

  it('takes a monster with natural armour and no items', () => {
    const plain = {
      ...grist,
      items: [],
      system: { ...grist.system, attributes: { ...grist.system.attributes, ac: { flat: 13, calc: 'natural' } } },
    };
    expect(fromFoundry(plain, 'own:x')).toMatchObject({ ac: 13, groups: [] });
  });
});
