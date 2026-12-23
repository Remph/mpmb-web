// The icons for whoever has no picture: what a name and a kind say, in both languages, and that every icon is there.
import { describe, expect, it } from 'vitest';
import srdCreatures from './data/srd-creatures.json' with { type: 'json' };
import paths from './data/icons.json' with { type: 'json' };
import { DRAWN } from '../../tools/make-picture-icons.ts';
import { ICON_ARTISTS } from './icon-artists.ts';
import { findIcons, ICONS, iconName, monsterIcon, treasureIcon } from './icons.ts';
import type { Monster } from './monster.ts';

const HUMANOID = 'Medium or Small Humanoid';

describe('a creature without a picture', () => {
  it.each([
    ['Giant Crab', 'Medium Beast', 'crab'],
    ['Giant Weasel', 'Medium Beast', 'beast'],
    ['Fire Giant', 'Huge Giant', 'giant'],
    ['Swarm of Rats', 'Medium Swarm of Tiny Beasts', 'rat'],
    ['Swarm of Crawling Claws', 'Medium Swarm of Tiny Undead', 'undead'],
    ['Giant Seahorse', 'Large Beast', 'seahorse'],
    ['Bugbear Warrior', 'Medium Fey (Goblinoid)', 'goblin'],
    ['Hobgoblin Captain', 'Medium Fey (Goblinoid)', 'goblin'],
    ['Saber-Toothed Tiger', 'Large Beast', 'tiger'],
    ['Tyrannosaurus Rex', 'Huge Beast', 'dinosaur'],
    ['Water Elemental', 'Large Elemental', 'waterElemental'],
    ['Fire Elemental', 'Large Elemental', 'elemental'],
    ['Ogre Zombie', 'Large Undead', 'zombie'],
    ['Adult Red Dragon', 'Huge Dragon', 'dragon'],
    ['The Bellkeeper', 'Large Undead', 'undead'],
  ])('%s (%s) is drawn as %s', (name, kind, icon) => {
    expect(monsterIcon(name, kind)).toBe(icon);
  });

  it('draws people by their trade, others by what they are', () => {
    expect(monsterIcon('Bandit Captain', HUMANOID)).toBe('rogue');
    expect(monsterIcon('Tough Boss', HUMANOID)).toBe('humanoid');
    expect(monsterIcon('Sahuagin Warrior', 'Medium Fiend')).toBe('fiend');
    expect(monsterIcon('Wache am Tor', '')).toBe('guard');
  });

  it('reads German names and kinds', () => {
    expect(monsterIcon('Riesenkrabbe', 'Mittelgroßes Tier')).toBe('crab');
    expect(monsterIcon('Frostriese', '')).toBe('giant');
    expect(monsterIcon('Der Glöckner', 'Großer Untoter')).toBe('undead');
    expect(monsterIcon('Kapitän Brack', 'Mittelgroßer Humanoider')).toBe('humanoid');
    expect(monsterIcon('Schwarm Ratten', 'Mittelgroßer Schwarm winziger Tiere')).toBe('rat');
    expect(monsterIcon('Riesige Spinnen', '')).toBe('spider');
    expect(monsterIcon('Aufgeriebener Schwarm', 'Mittelgroßer Schwarm winziger Tiere')).toBe('beast');
  });

  it('puts German endings on German words only: a surname is no bird', () => {
    expect(monsterIcon('Ravenna Crowe', HUMANOID)).toBe('humanoid');
  });

  it('has something for a monster that says nothing', () => {
    expect(monsterIcon('Grblx', '')).toBe('monstrosity');
  });

  it('finds an icon for everything in the SRD', () => {
    const drawn = (srdCreatures as Monster[]).map((m) => monsterIcon(m.name, m.kind));
    // Only the real monstrosities without an icon of their own fall back on it.
    const vague = (srdCreatures as Monster[]).filter(
      (m, i) => drawn[i] === 'monstrosity' && !m.kind.includes('Monstrosity'),
    );
    expect(vague).toEqual([]);
  });
});

describe('a treasure without a picture', () => {
  it.each([
    ['Potion of Healing', 'magic', 'potion'],
    ['Heiltränke', 'magic', 'potion'],
    ['Zwei Dolche', 'magic', 'dagger'],
    ['Alte Schriftrollen', 'magic', 'scroll'],
    ['Zauberstäbe', 'magic', 'wand'],
    ['Festgewand', 'magic', 'cloak'],
    ['Heiltrank', 'magic', 'potion'],
    ['Ring of the Ram', 'magic', 'ring'],
    ['Longsword +1', 'magic', 'sword'],
    ['Langschwert der Rache', 'magic', 'sword'],
    ['Cloak of the Bat', 'magic', 'cloak'],
    ['The Cracked Bell', 'magic', 'bell'],
    ['String of Knots', 'magic', 'magic'],
    ['Dragon hide', 'material', 'hide'],
    ['Star dust', 'material', 'material'],
    ['Key money', 'coins', 'coins'],
  ] as const)('%s (%s) is drawn as %s', (name, kind, icon) => {
    expect(treasureIcon(name, kind)).toBe(icon);
  });
});

describe('the set', () => {
  it('has an outline, a credited artist and a name in both languages for every icon', () => {
    const keys = ICONS.map((icon) => icon.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(paths).toSorted()).toEqual(keys.toSorted());
    expect(Object.keys(DRAWN).toSorted()).toEqual(keys.toSorted());
    expect(new Set(Object.values(DRAWN).map(([, artist]) => artist))).toEqual(new Set(ICON_ARTISTS));
    expect(iconName('crab', 'en')).toBe('Crab');
    expect(iconName('crab', 'de')).toBe('Krabbe');
  });

  it('is searched in both languages', () => {
    expect(findIcons(' SWORD').map((icon) => icon.key)).toEqual(['sword']);
    expect(findIcons('schwert').map((icon) => icon.key)).toContain('sword');
    expect(findIcons('')).toHaveLength(ICONS.length);
    expect(findIcons('xyzzy')).toEqual([]);
  });
});
