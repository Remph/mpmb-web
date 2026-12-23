// Writes the outlines of the game master's icons (src/dm/data/icons.json) from the icon set of game-icons.net (CC BY 3.0).
// Every icon here is named with the artist who drew it. The set is read as it was published on 2022-09-27, on purpose:
// the app takes only pictures made by people, and that release is from before image generators drew icons like
// these. Adding an icon: it has to be in that release, its artist in src/dm/icon-artists.ts, its words in
// src/dm/icons.ts.
// The start page's class emblems (src/start/emblems.json) and the character sheet's icons (src/play/sheet-icons.json)
// come from the same release and are written along.
// Usage: npm pack @iconify-json/game-icons@1.1.0 && tar -xzf iconify-json-game-icons-1.1.0.tgz
//        node tools/make-picture-icons.ts package/icons.json
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { IconKey } from '../src/dm/icons.ts';
import type { Emblem } from '../src/start/emblems.ts';

export const ICONS_OUT = 'src/dm/data/icons.json';
const EMBLEMS_OUT = 'src/start/emblems.json';
const SHEET_ICONS_OUT = 'src/play/sheet-icons.json';

/** Our key: the icon's name in the set and its artist. */
export const DRAWN = {
  undead: ['death-skull', 'Sbed'],
  beast: ['paw-print', 'Lorc'],
  fey: ['fairy', 'Lorc'],
  dragon: ['dragon-head', 'Lorc'],
  construct: ['rock-golem', 'Delapouite'],
  fiend: ['daemon-skull', 'Lorc'],
  monstrosity: ['hydra', 'Lorc'],
  ooze: ['slime', 'Delapouite'],
  plant: ['carnivorous-plant', 'Delapouite'],
  elemental: ['flame', 'Carl Olsen'],
  aberration: ['tentacles-skull', 'Lorc'],
  giant: ['ogre', 'Delapouite'],
  celestial: ['angel-wings', 'Lorc'],
  bat: ['bat', 'Skoll'],
  bear: ['bear-head', 'Delapouite'],
  boar: ['boar', 'Caro Asercion'],
  bull: ['bull-horns', 'Lorc'],
  cat: ['cat', 'Lorc'],
  centipede: ['centipede', 'Lorc'],
  crab: ['crab', 'Lorc'],
  deer: ['deer-head', 'Caro Asercion'],
  dinosaur: ['dinosaur-rex', 'Lorc'],
  dog: ['hound', 'Lorc'],
  eagle: ['eagle-head', 'Delapouite'],
  elephant: ['elephant-head', 'Delapouite'],
  fish: ['school-of-fish', 'Delapouite'],
  fox: ['fox-head', 'Lorc'],
  frog: ['frog', 'Lorc'],
  goat: ['goat', 'Skoll'],
  gorilla: ['gorilla', 'Delapouite'],
  horse: ['horse-head', 'Lorc'],
  hyena: ['hyena-head', 'Caro Asercion'],
  lion: ['lion', 'Lorc'],
  lizard: ['lizardman', 'Lorc'],
  octopus: ['octopus', 'Lorc'],
  owl: ['owl', 'Lorc'],
  rat: ['rat', 'Delapouite'],
  raven: ['raven', 'Lorc'],
  scorpion: ['scorpion', 'Lorc'],
  seahorse: ['seahorse', 'Delapouite'],
  shark: ['shark-jaws', 'Lorc'],
  snake: ['snake', 'Lorc'],
  spider: ['hanging-spider', 'Lorc'],
  tiger: ['tiger-head', 'Delapouite'],
  turtle: ['sea-turtle', 'Delapouite'],
  vulture: ['vulture', 'Lorc'],
  wasp: ['wasp-sting', 'Lorc'],
  whale: ['sperm-whale', 'Delapouite'],
  wolf: ['wolf-head', 'Lorc'],
  centaur: ['centaur', 'Delapouite'],
  devil: ['devil-mask', 'Delapouite'],
  ghost: ['ghost', 'Lorc'],
  goblin: ['goblin-head', 'Delapouite'],
  griffin: ['griffin-symbol', 'Delapouite'],
  hag: ['witch-face', 'Cathelineau'],
  harpy: ['harpy', 'Lorc'],
  imp: ['imp', 'Lorc'],
  kobold: ['horned-reptile', 'Delapouite'],
  kraken: ['kraken-tentacle', 'Delapouite'],
  medusa: ['medusa-head', 'Cathelineau'],
  merfolk: ['mermaid', 'Delapouite'],
  mimic: ['mimic-chest', 'Delapouite'],
  minotaur: ['minotaur', 'Lorc'],
  mummy: ['mummy-head', 'Delapouite'],
  mushroom: ['mushroom-gills', 'Lorc'],
  orc: ['orc-head', 'Delapouite'],
  pegasus: ['pegasus', 'Skoll'],
  reaper: ['grim-reaper', 'Lorc'],
  skeleton: ['skull-crossed-bones', 'Lorc'],
  sphinx: ['greek-sphinx', 'Delapouite'],
  tree: ['evil-tree', 'Lorc'],
  troll: ['troll', 'Skoll'],
  unicorn: ['unicorn', 'Delapouite'],
  vampire: ['vampire-dracula', 'Delapouite'],
  werewolf: ['werewolf', 'Lorc'],
  worm: ['worm-mouth', 'Lorc'],
  zombie: ['shambling-zombie', 'Delapouite'],
  airElemental: ['whirlwind', 'Lorc'],
  earthElemental: ['falling-rocks', 'Delapouite'],
  waterElemental: ['big-wave', 'Lorc'],
  humanoid: ['cowled', 'Lorc'],
  person: ['person', 'Delapouite'],
  rogue: ['hooded-figure', 'DarkZaitzev'],
  archer: ['archer', 'Delapouite'],
  berserker: ['viking-head', 'Delapouite'],
  dwarf: ['dwarf-face', 'Delapouite'],
  elf: ['woman-elf-face', 'Delapouite'],
  guard: ['guards', 'Delapouite'],
  knight: ['black-knight-helm', 'Delapouite'],
  mage: ['wizard-face', 'Delapouite'],
  noble: ['throne-king', 'Delapouite'],
  pirate: ['pirate-captain', 'Delapouite'],
  priest: ['monk-face', 'Delapouite'],
  warrior: ['spartan-helmet', 'Delapouite'],
  magic: ['magic-axe', 'Delapouite'],
  amulet: ['gem-pendant', 'Lorc'],
  armor: ['breastplate', 'Lorc'],
  arrow: ['arrow-flights', 'Lorc'],
  axe: ['battle-axe', 'Lorc'],
  bag: ['swap-bag', 'Lorc'],
  backpack: ['knapsack', 'Lorc'],
  bell: ['ringing-bell', 'Lorc'],
  belt: ['belt-buckles', 'Lorc'],
  book: ['spell-book', 'Delapouite'],
  boots: ['boots', 'Lorc'],
  bow: ['pocket-bow', 'Lorc'],
  chest: ['locked-chest', 'Lorc'],
  cloak: ['cloak', 'Lucas'],
  crossbow: ['crossbow', 'Carl Olsen'],
  crown: ['crown', 'Lorc'],
  cup: ['trophy-cup', 'Delapouite'],
  dagger: ['plain-dagger', 'Lorc'],
  feather: ['feather', 'Lorc'],
  gloves: ['gloves', 'Delapouite'],
  hammer: ['warhammer', 'Delapouite'],
  helmet: ['crested-helmet', 'Lorc'],
  horn: ['hunting-horn', 'Lorc'],
  instrument: ['lyre', 'Lorc'],
  key: ['key', 'Sbed'],
  lantern: ['lantern-flame', 'Lorc'],
  letter: ['envelope', 'Lorc'],
  map: ['treasure-map', 'Lorc'],
  mask: ['drama-masks', 'Lorc'],
  orb: ['crystal-ball', 'Lorc'],
  poison: ['poison-bottle', 'Lorc'],
  potion: ['potion-ball', 'Lorc'],
  ring: ['diamond-ring', 'Delapouite'],
  rope: ['rope-coil', 'Delapouite'],
  scroll: ['tied-scroll', 'Lorc'],
  shield: ['checked-shield', 'Lorc'],
  spear: ['spears', 'Lorc'],
  staff: ['wizard-staff', 'Lorc'],
  sword: ['broadsword', 'Lorc'],
  wand: ['crystal-wand', 'Lorc'],
  coins: ['two-coins', 'Delapouite'],
  material: ['metal-bar', 'Lorc'],
  bone: ['crossed-bones', 'Lorc'],
  cloth: ['rolled-cloth', 'Delapouite'],
  diamond: ['cut-diamond', 'Lorc'],
  gems: ['gems', 'Lorc'],
  herbs: ['herbs-bundle', 'Delapouite'],
  hide: ['animal-hide', 'Delapouite'],
  ore: ['ore', 'Faithtoken'],
  wood: ['wood-pile', 'Delapouite'],
  anvil: ['anvil', 'Lorc'],
  fog: ['fog', 'Delapouite'],
  burning: ['burning-tree', 'Lorc'],
  storm: ['lightning-storm', 'Lorc'],
  lava: ['lava', 'Sbed'],
  ice: ['snowflake-2', 'Lorc'],
  barrier: ['bell-shield', 'Lorc'],
} as const satisfies Record<IconKey, readonly [name: string, artist: string]>;

/** The start page's emblems: the icon's name in the set and its artist. */
export const EMBLEMS_DRAWN = {
  artificer: ['anvil', 'Lorc'],
  barbarian: ['battle-axe', 'Lorc'],
  bard: ['lyre', 'Lorc'],
  cleric: ['holy-symbol', 'Lorc'],
  druid: ['bear-head', 'Delapouite'],
  fighter: ['crossed-swords', 'Lorc'],
  monk: ['fist', 'Skoll'],
  paladin: ['visored-helm', 'Lorc'],
  ranger: ['pocket-bow', 'Lorc'],
  rogue: ['cowled', 'Lorc'],
  sorcerer: ['flame', 'Carl Olsen'],
  warlock: ['warlock-eye', 'Delapouite'],
  wizard: ['pointy-hat', 'Lorc'],
  other: ['hooded-figure', 'DarkZaitzev'],
  dm: ['spiked-dragon-head', 'Delapouite'],
} as const satisfies Record<Emblem, readonly [name: string, artist: string]>;

/**
 * The character sheet's own icons: the phone's tabs, the Drink button and the two empty picture frames. Checks has a
 * d10: the d20 of the set has twenty small numbers, which run together at a tab's size.
 */
export const SHEET_ICONS_DRAWN = {
  combat: ['broadsword', 'Lorc'],
  spells: ['wizard-staff', 'Lorc'],
  checks: ['d10', 'Skoll'],
  inventory: ['knapsack', 'Lorc'],
  drink: ['standing-potion', 'Lorc'],
  portrait: ['cowled', 'Lorc'],
  symbol: ['griffin-shield', 'Delapouite'],
} as const satisfies Record<string, readonly [name: string, artist: string]>;

interface IconSet {
  icons: Record<string, { body: string } | undefined>;
}

/**
 * The outline in an icon's body.
 * Matches 'm9 9h1' in '<path fill="currentColor" d="m9 9h1"/>'; doesn't match 'currentColor'.
 * Try it: https://regex101.com/?regex=%20d%3D%22%28%5B%5E%22%5D%2B%29%22&testString=%3Cpath%20fill%3D%22currentColor%22%20d%3D%22m9%209h1%22%2F%3E
 */
const OUTLINE = / d="([^"]+)"/;

function write(file: string): void {
  const set = JSON.parse(fs.readFileSync(file, 'utf8')) as IconSet;
  const save = (out: string, drawn: Record<string, readonly [name: string, artist: string]>) => {
    const outlines = Object.entries(drawn).map(([key, [name]]) => {
      const outline = OUTLINE.exec(set.icons[name]?.body ?? '')?.[1];
      if (!outline) throw new Error(`No outline for ${name}`);
      return [key, outline];
    });
    fs.writeFileSync(out, `${JSON.stringify(Object.fromEntries(outlines), null, 1)}\n`);
    console.log(`${out}: ${outlines.length} icons`);
  };
  save(ICONS_OUT, DRAWN);
  save(EMBLEMS_OUT, EMBLEMS_DRAWN);
  save(SHEET_ICONS_OUT, SHEET_ICONS_DRAWN);
}

const file = process.argv[2];
if (file && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) write(file);
