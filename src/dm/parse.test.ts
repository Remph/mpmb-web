/* eslint-disable ts-patterns/no-magic-numbers -- the numbers are the stat blocks' test data */
// Reading a pasted stat block (the group's game master's template, 2026-12-09) and writing one back. Mother Grist is invented for the
// mock-ups; nothing here comes from the group's own monsters.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Monster } from './monster.ts';
import { parseStatBlock, statBlockText, templateText } from './parse.ts';

const GRIST = `Mother Grist
Large Fey, CR 9
AC 16, HP 220, Speed 9 m, Initiative +3
STR 18 DEX 14 CON 18 INT 13 WIS 16 CHA 16
Saving Throws Con +8, Wis +7
Resistances cold, necrotic
Immunities poison
Vulnerability fire
Condition Immunities charmed, frightened, poisoned
Senses darkvision 18 m, passive Perception 17

Traits
Magic Resistance. Advantage on saves against spells and magical effects.
Flour Dust. Ranged attacks from more than 9 m away have Disadvantage against her.

Actions
Multiattack. Two Claws, or one Claw and one Hex.
Claw. +8 to hit, reach 1.5 m. Hit: 15 slashing damage.
Hex. +7 to hit, range 18 m. Hit: 13 necrotic damage and a curse (d4).
1\tCurdle. DC 15 Constitution save or Poisoned to the end of its next turn
2\tClog. DC 15 Strength save or Restrained to the start of her next turn

Bonus Actions
Flour Cloud. Teleports up to 9 m to a place she can see.

Reactions
Spiteful Rebuke. When a creature within 9 m hits her: DC 15 Wisdom save or 9 psychic damage.

Legendary Actions (3)
Claw (1). One Claw attack.
Shriek (2). DC 15 Wisdom save, every enemy within 9 m, Frightened to the end of its next turn.

Lair Actions

Mill Sprites
At 110 hit points two Mill Sprites appear and act right after her.
Mill Sprite. AC 13, 22 hit points, fly 12 m. Sting +5 to hit, 6 piercing damage.`;

describe('parseStatBlock', () => {
  const { monster, report } = parseStatBlock(GRIST);

  it('reads the header: name, kind, challenge and the numbers on one line', () => {
    expect(monster).toMatchObject({
      name: 'Mother Grist',
      kind: 'Large Fey',
      cr: '9',
      ac: 16,
      hp: 220,
      hpDice: '',
      speed: '9 m',
      initiative: 3,
      scores: [18, 14, 18, 13, 16, 16],
      saves: [null, null, 8, null, 7, null],
      defences: {
        resist: 'cold, necrotic',
        immune: 'poison',
        vulnerable: 'fire',
        never: 'charmed, frightened, poisoned',
      },
      notes: ['Senses darkvision 18 m, passive Perception 17'],
    });
  });

  it('puts each heading into its box, the uses of legendary actions too', () => {
    expect(monster.groups.map((g) => [g.kind, g.title ?? '', g.uses ?? 0, g.entries.length])).toEqual([
      ['traits', '', 0, 2],
      ['actions', '', 0, 3],
      ['bonus', '', 0, 1],
      ['reactions', '', 0, 1],
      ['legendary', '', 3, 2],
      ['other', 'Mill Sprites', 0, 2],
    ]);
    expect(monster.groups[4]?.entries[0]).toEqual({ name: 'Claw (1)', text: 'One Claw attack.' });
  });

  it("keeps a die table's rows with the entry above them", () => {
    const hex = monster.groups[1]?.entries[2];
    expect(hex?.name).toBe('Hex');
    expect(hex?.text.split('\n')).toEqual([
      '+7 to hit, range 18 m. Hit: 13 necrotic damage and a curse (d4).',
      '1\tCurdle. DC 15 Constitution save or Poisoned to the end of its next turn',
      '2\tClog. DC 15 Strength save or Restrained to the start of her next turn',
    ]);
  });

  it('keeps a die table typed with spaces too, not only with tabs', () => {
    const { monster: spaced } = parseStatBlock(
      'X\n\nActions\nHex. A curse (d4):\n1  Curdle. Poisoned.\n2  Clog. Restrained.',
    );
    expect(spaced.groups[0]?.entries).toEqual([
      { name: 'Hex', text: 'A curse (d4):\n1  Curdle. Poisoned.\n2  Clog. Restrained.' },
    ]);
  });

  it('says what it found and what it left out', () => {
    expect(report).toMatchObject({ boxes: 6, entries: 11, empty: ['Lair Actions'], notes: [] });
    expect(report.marks).toBeGreaterThan(10);
  });

  it('reads hit points as dice, or as a number with dice', () => {
    expect(parseStatBlock('X\nHP 4d8+4').monster).toMatchObject({ hp: 22, hpDice: '4d8+4' });
    expect(parseStatBlock('X\nHit Points 45 (6d10 + 12)').monster).toMatchObject({ hp: 45, hpDice: '6d10+12' });
    expect(parseStatBlock('X\nTP 22 (4W8+4)').monster).toMatchObject({ hp: 22, hpDice: '4d8+4' });
  });

  it('reads the 2024 layout: a score, its modifier and its save (kept when it differs from the modifier)', () => {
    const { monster: goblin } = parseStatBlock(
      'Goblin Warrior\nSmall Fey (Goblinoid), Neutral Evil\nAC 15 Initiative +2 (12)\nHP 10 (3d6)\nSpeed 30 ft.\n' +
        'Str 8 −1 −1 Dex 15 +2 +4 Con 10 +0 +0\nInt 10 +0 +0 Wis 8 −1 −1 Cha 8 −1 −1\nSkills Stealth +6\nCR 1/4 (XP 50; PB +2)\n\nActions\nScimitar. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.',
    );
    expect(goblin).toMatchObject({
      name: 'Goblin Warrior',
      kind: 'Small Fey (Goblinoid), Neutral Evil',
      cr: '1/4',
      ac: 15,
      initiative: 2,
      hp: 10,
      hpDice: '3d6',
      speed: '30 ft',
      scores: [8, 15, 10, 10, 8, 8],
      saves: [null, 4, null, null, null, null],
      notes: ['Skills Stealth +6'],
    });
  });

  it('reads German headings and keys', () => {
    const { monster: wolf } = parseStatBlock(
      'Wolf\nMittelgroßes Tier, HG 1/4\nRK 12, TP 11 (2W8+2), Bewegung 12 m\nSTÄ 14 GES 15 KON 12 INT 3 WEI 12 CHA 6\n\nMerkmale\nRudeltaktik. Vorteil.\n\nAktionen\nBiss. +4 zum Treffen. Treffer: 5 Stich.\n\nBonusaktionen\nSprung. Weit.',
    );
    expect(wolf).toMatchObject({ kind: 'Mittelgroßes Tier', cr: '1/4', ac: 12, hp: 11, speed: '12 m' });
    expect(wolf.scores).toEqual([14, 15, 12, 3, 12, 6]);
    expect(wolf.groups.map((g) => g.kind)).toEqual(['traits', 'actions', 'bonus']);
  });

  it('reads the 2014 layout: names over scores, and traits after the challenge without a heading', () => {
    const { monster: goblin, report: said } = parseStatBlock(
      'Goblin\nSmall humanoid (goblinoid), neutral evil\nArmor Class 15 (leather armor, shield)\nHit Points 7 (2d6)\n' +
        'Speed 30 ft.\nSTR DEX CON INT WIS CHA\n8 (−1) 14 (+2) 10 (+0) 10 (+0) 8 (−1) 8 (−1)\nSkills Stealth +6\n' +
        'Senses darkvision 60 ft., passive Perception 9\nChallenge 1/4 (50 XP)\nProficiency Bonus +2\n' +
        'Nimble Escape. The goblin can take the Disengage or Hide action.\nIt does so as a bonus action.\n\n' +
        'Actions\nScimitar. Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: 5 (1d6 + 2) slashing damage.',
    );
    expect(goblin).toMatchObject({ cr: '1/4', ac: 15, hp: 7, scores: [8, 14, 10, 10, 8, 8] });
    expect(goblin.notes).toEqual([
      'Skills Stealth +6',
      'Senses darkvision 60 ft., passive Perception 9',
      'Proficiency Bonus +2',
    ]);
    expect(goblin.groups.map((g) => [g.kind, g.entries.map((e) => e.name)])).toEqual([
      ['traits', ['Nimble Escape']],
      ['actions', ['Scimitar']],
    ]);
    expect(goblin.groups[0]?.entries[0]?.text).toContain('\nIt does so as a bonus action.');
    expect(said.notes).toEqual([]);
  });

  it('reads each 2014 score under its own name too', () => {
    const { monster: m } = parseStatBlock('M\nSTR\n18 (+4)\nDEX\n8 (-1)\nCON\n16');
    expect(m.scores).toEqual([18, 8, 16, null, null, null]);
  });

  it('reads the German 2024 table\'s short names in capitals, not the word "in"', () => {
    const { monster: m, report: said } = parseStatBlock(
      'Goblin-Krieger\nKleines Feenwesen\nRK 15\nMOD RW MOD RW MOD RW\nST 8 −1 −1 GE 15 +2 +2 KO 10 +0 +0\n' +
        'IN 10 +0 +0 WE 8 −1 +1 CH 8 −1 −1\nRettungswürfe KO +2\nAusrüstung Krummsäbel\nSchadensresistenzen Gift\nRuft in 10 m Entfernung',
    );
    expect(m.scores).toEqual([8, 15, 10, 10, 8, 8]);
    expect(m.saves).toEqual([null, null, 2, null, 1, null]);
    expect(m.defences).toEqual({ resist: 'Gift' });
    expect(said.notes).toEqual(['Ruft in 10 m Entfernung']);
  });

  it('keeps a line it does not know as a note, and says so', () => {
    const { monster: odd, report: said } = parseStatBlock(
      'Odd\nTiny Ooze\nSmells of wet socks\n\nActions\nOoze. Gloop.',
    );
    expect(odd.notes).toEqual(['Smells of wet socks']);
    expect(said.notes).toEqual(['Smells of wet socks']);
  });

  it('takes text before any entry name as an entry without a name', () => {
    const { monster: m } = parseStatBlock('M\n\nLegendary Actions\nLegendary Action Uses: 2\nBite. A bite.');
    expect(m.groups[0]).toEqual({
      kind: 'legendary',
      uses: 2,
      entries: [
        { name: '', text: 'Legendary Action Uses: 2' },
        { name: 'Bite', text: 'A bite.' },
      ],
    });
  });

  it('gives a name only when nothing else was typed', () => {
    expect(parseStatBlock('Just a name').monster).toMatchObject({ name: 'Just a name', groups: [] });
    expect(parseStatBlock('').monster.name).toBe('');
  });
});

describe('statBlockText', () => {
  const srd = JSON.parse(fs.readFileSync('src/dm/data/srd-creatures.json', 'utf8')) as Monster[];

  it('writes every SRD monster so that reading it back gives the same monster', () => {
    const changed = srd.filter((m) => {
      const { id: _, source: __, ...data } = m;
      return JSON.stringify(parseStatBlock(statBlockText(data)).monster) !== JSON.stringify(data);
    });
    expect(changed.map((m) => m.name)).toEqual([]);
  });

  it('writes Mother Grist back the same', () => {
    const { monster } = parseStatBlock(GRIST);
    expect(parseStatBlock(statBlockText(monster)).monster).toEqual(monster);
  });

  it('starts a new monster with the six headings', () => {
    const { monster, report } = parseStatBlock(templateText());
    expect(report.empty).toEqual([
      'Traits',
      'Actions',
      'Bonus Actions',
      'Reactions',
      'Legendary Actions',
      'Lair Actions',
    ]);
    expect(monster.ac).toBe(12);
  });
});
