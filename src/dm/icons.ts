// The icons the game master's area draws for whoever or whatever has no picture of its own: by the name where a word of
// it says enough ("Giant Crab", "Potion of Healing"), else by the creature type or the kind of treasure. They come
// from game-icons.net, drawn by people and credited in the About window (icon-artists.ts); tools/make-picture-icons.ts
// writes their outlines into data/icons.json. The words serve the search in the picture window too, and the first
// of them is what a screen reader hears.
import type { Lang } from '../i18n.ts';
import type { TreasureKind } from './encounter.ts';
import paths from './data/icons.json' with { type: 'json' };

/** In the picture window's order. A person's trade counts less than what they are: a Goblin Warrior is a goblin. */
export const ICON_GROUPS = ['creature', 'person', 'thing', 'place'] as const;
export type IconGroup = (typeof ICON_GROUPS)[number];

type Words = Record<Lang, string>;

/** The words of each icon, parted by commas, the first one its name. */
const WORDS = {
  creature: {
    undead: { en: 'Undead, skull, lich, wight, ghoul, ghast', de: 'Untoter, Untote, Schädel, Leichnam, Ghul' },
    beast: { en: 'Beast, animal, paw', de: 'Tier, Bestie, Pfote' },
    fey: { en: 'Fey, fairy, pixie, sprite, butterfly', de: 'Feenwesen, Fee, Pixie, Schmetterling' },
    dragon: { en: 'Dragon, wyvern, wyrm, drake, pseudodragon', de: 'Drache, Wyvern, Drachen, Lindwurm' },
    construct: { en: 'Construct, golem', de: 'Konstrukt, Golem' },
    fiend: { en: 'Fiend, demon', de: 'Unhold, Dämon' },
    monstrosity: { en: 'Monstrosity, monster, hydra', de: 'Monstrosität, Monster, Hydra' },
    ooze: { en: 'Ooze, slime, jelly, pudding', de: 'Schlick, Schleim, Gallerte' },
    plant: { en: 'Plant', de: 'Pflanze' },
    elemental: { en: 'Elemental, fire, flame', de: 'Elementar, Elementarwesen, Feuer, Flamme' },
    aberration: { en: 'Aberration, mind flayer', de: 'Aberration, Gedankenschinder' },
    giant: { en: 'Giant, ogre, ettin', de: 'Riese, Riesin, Oger, Ettin' },
    celestial: { en: 'Celestial, angel, deva', de: 'Celestischer, Himmlischer, Engel, Deva' },
    bat: { en: 'Bat', de: 'Fledermaus, Fledermäuse' },
    bear: { en: 'Bear, owlbear, werebear', de: 'Bär, Eulenbär, Werbär' },
    boar: { en: 'Boar, pig, wereboar', de: 'Eber, Wildschwein, Schwein, Keiler' },
    bull: { en: 'Bull, ox, cow, gorgon, buffalo', de: 'Stier, Bulle, Ochse, Kuh, Büffel' },
    cat: { en: 'Cat, panther', de: 'Katze, Panther' },
    centipede: { en: 'Centipede', de: 'Tausendfüßler, Hundertfüßler' },
    crab: { en: 'Crab', de: 'Krabbe, Krebs' },
    deer: { en: 'Deer, elk, stag, moose', de: 'Hirsch, Reh, Elch' },
    dinosaur: { en: 'Dinosaur, saurus, rex, triceratops, raptor', de: 'Dinosaurier, Saurier, Saurus, Triceratops' },
    dog: { en: 'Dog, hound, mastiff, jackal', de: 'Hund, Mastiff, Schakal' },
    eagle: { en: 'Eagle, hawk, falcon, roc', de: 'Adler, Falke, Habicht, Bussard' },
    elephant: { en: 'Elephant, mammoth', de: 'Elefant, Mammut' },
    fish: { en: 'Fish, piranha', de: 'Fisch, Fische, Piranha' },
    fox: { en: 'Fox', de: 'Fuchs' },
    frog: { en: 'Frog, toad', de: 'Frosch, Kröte' },
    goat: { en: 'Goat, ram, sheep', de: 'Ziege, Widder, Schaf' },
    gorilla: { en: 'Ape, gorilla, baboon, monkey', de: 'Affe, Gorilla, Pavian' },
    horse: {
      en: 'Horse, pony, mule, nightmare, donkey, stallion',
      de: 'Pferd, Pony, Maultier, Esel, Hengst, Nachtmahr',
    },
    hyena: { en: 'Hyena, gnoll', de: 'Hyäne, Gnoll' },
    lion: { en: 'Lion, manticore', de: 'Löwe, Löwin, Mantikor' },
    lizard: { en: 'Lizard, crocodile, lizardfolk, alligator', de: 'Echse, Krokodil, Echsenmensch, Alligator' },
    octopus: { en: 'Octopus, squid', de: 'Oktopus, Krake, Tintenfisch' },
    owl: { en: 'Owl', de: 'Eule' },
    rat: { en: 'Rat, mouse, wererat', de: 'Ratte, Maus, Werratte' },
    raven: { en: 'Raven, crow, bird', de: 'Rabe, Krähe, Vogel' },
    scorpion: { en: 'Scorpion', de: 'Skorpion' },
    seahorse: { en: 'Seahorse', de: 'Seepferdchen' },
    shark: { en: 'Shark', de: 'Hai, Haie, Riffhai, Riesenhai' },
    snake: { en: 'Snake, naga, serpent, couatl', de: 'Schlange, Naga, Couatl' },
    spider: { en: 'Spider, ettercap, drider', de: 'Spinne, Ettercap, Drider' },
    tiger: { en: 'Tiger', de: 'Tiger, Wertiger' },
    turtle: { en: 'Turtle, tortoise, archelon', de: 'Schildkröte' },
    vulture: { en: 'Vulture', de: 'Geier' },
    wasp: { en: 'Wasp, insect, fly, bee, stirge, beetle', de: 'Wespe, Insekt, Insekten, Fliege, Biene, Käfer' },
    whale: { en: 'Whale', de: 'Wal, Wale, Schwertwal' },
    wolf: { en: 'Wolf, wolves, worg, warg', de: 'Wolf, Wölfe, Worg, Warg' },
    centaur: { en: 'Centaur', de: 'Zentaur' },
    devil: { en: 'Devil', de: 'Teufel' },
    ghost: { en: 'Ghost, specter, spectre, wraith, spirit, wisp', de: 'Geist, Gespenst, Phantom, Irrlicht' },
    goblin: { en: 'Goblin, bugbear', de: 'Goblin, Grottenschrat' },
    griffin: { en: 'Griffon, griffin, hippogriff', de: 'Greif, Hippogreif' },
    hag: { en: 'Hag, witch', de: 'Vettel, Hexe' },
    harpy: { en: 'Harpy', de: 'Harpyie' },
    imp: { en: 'Imp, quasit, gargoyle', de: 'Imp, Quasit, Gargyl, Wasserspeier' },
    kobold: { en: 'Kobold, reptile, dragonborn', de: 'Kobold, Reptil, Drachenblütiger' },
    kraken: { en: 'Kraken, tentacle, roper', de: 'Kraken, Tentakel, Fangarm' },
    medusa: { en: 'Medusa', de: 'Medusa' },
    merfolk: { en: 'Merfolk, mermaid', de: 'Meervolk, Meerjungfrau' },
    mimic: { en: 'Mimic', de: 'Mimik, Mimikry' },
    minotaur: { en: 'Minotaur', de: 'Minotaurus' },
    mummy: { en: 'Mummy', de: 'Mumie' },
    mushroom: { en: 'Mushroom, fungus, myconid', de: 'Pilz, Myconid' },
    orc: { en: 'Orc', de: 'Ork' },
    pegasus: { en: 'Pegasus', de: 'Pegasus' },
    reaper: { en: 'Reaper, death', de: 'Sensenmann, Tod' },
    skeleton: { en: 'Skeleton, bones', de: 'Skelett, Knochen' },
    sphinx: { en: 'Sphinx', de: 'Sphinx' },
    tree: { en: 'Tree, treant', de: 'Baum, Baumhirte, Treant' },
    troll: { en: 'Troll', de: 'Troll' },
    unicorn: { en: 'Unicorn', de: 'Einhorn' },
    vampire: { en: 'Vampire', de: 'Vampir' },
    werewolf: { en: 'Werewolf, lycanthrope', de: 'Werwolf, Lykanthrop' },
    worm: { en: 'Worm', de: 'Wurm' },
    zombie: { en: 'Zombie', de: 'Zombie' },
    airElemental: { en: 'Air elemental, whirlwind, tornado, djinni', de: 'Luftelementar, Wirbelwind, Dschinni' },
    earthElemental: { en: 'Earth elemental, rockfall, landslide', de: 'Erdelementar, Steinschlag, Erdrutsch' },
    waterElemental: { en: 'Water elemental, wave, water', de: 'Wasserelementar, Welle, Wasser' },
  },
  person: {
    humanoid: { en: 'Humanoid, stranger, hood', de: 'Humanoider, Humanoide, Fremder, Kapuze' },
    person: { en: 'Person, commoner, villager', de: 'Person, Gemeiner, Bürger, Dorfbewohner' },
    rogue: { en: 'Bandit, thief, assassin, rogue, spy, scout', de: 'Bandit, Dieb, Assassine, Räuber, Spion, Späher' },
    archer: { en: 'Archer, hunter, ranger', de: 'Bogenschütze, Jäger, Waldläufer' },
    berserker: { en: 'Berserker, barbarian, viking', de: 'Berserker, Barbar, Wikinger' },
    dwarf: { en: 'Dwarf', de: 'Zwerg, Zwergin' },
    elf: { en: 'Elf, drow', de: 'Elf, Elfe, Elfin, Drow' },
    guard: { en: 'Guard, soldier, sentinel', de: 'Wache, Soldat, Wächter' },
    knight: { en: 'Knight, paladin', de: 'Ritter, Paladin' },
    mage: { en: 'Mage, wizard, sorcerer, archmage', de: 'Magier, Zauberer, Erzmagier, Hexer' },
    noble: { en: 'Noble, king, queen, lord', de: 'Adliger, Adlige, König, Königin' },
    pirate: { en: 'Pirate', de: 'Pirat, Piratin' },
    priest: { en: 'Priest, monk, brother, acolyte, cleric', de: 'Priester, Mönch, Bruder, Akolyth, Kleriker' },
    warrior: { en: 'Warrior, gladiator, fighter, veteran', de: 'Krieger, Gladiator, Kämpfer, Veteran' },
  },
  thing: {
    magic: { en: 'Magic item', de: 'Magischer Gegenstand' },
    amulet: { en: 'Amulet, necklace, pendant, periapt, medallion', de: 'Amulett, Halskette, Anhänger, Medaillon' },
    armor: { en: 'Armor, armour, breastplate, plate, mail', de: 'Rüstung, Brustplatte, Harnisch, Panzer' },
    arrow: { en: 'Arrow, bolt, ammunition', de: 'Pfeil, Pfeile, Bolzen, Munition' },
    axe: { en: 'Axe, battleaxe, greataxe, handaxe', de: 'Axt, Äxte, Beil, Streitaxt, Großaxt, Zweihandaxt' },
    bag: { en: 'Bag, pouch, sack', de: 'Beutel, Sack, Tasche' },
    backpack: { en: 'Backpack, haversack', de: 'Rucksack, Tornister' },
    bell: { en: 'Bell, chime', de: 'Glocke, Glockenspiel' },
    belt: { en: 'Belt, girdle', de: 'Gürtel' },
    book: { en: 'Book, tome, manual, spellbook, grimoire', de: 'Buch, Bücher, Foliant, Handbuch, Zauberbuch' },
    boots: { en: 'Boots, slippers, shoes', de: 'Stiefel, Schuhe, Pantoffeln' },
    bow: { en: 'Bow, longbow, shortbow', de: 'Bogen, Langbogen, Kurzbogen' },
    chest: { en: 'Chest, box, casket, coffer', de: 'Truhe, Kiste, Kästchen, Schatulle' },
    cloak: { en: 'Cloak, cape, mantle, robe', de: 'Umhang, Mantel, Robe, Gewand' },
    crossbow: { en: 'Crossbow', de: 'Armbrust' },
    crown: { en: 'Crown, circlet, diadem, headband', de: 'Krone, Stirnreif, Diadem' },
    cup: { en: 'Cup, chalice, goblet, trophy', de: 'Kelch, Pokal, Becher' },
    dagger: { en: 'Dagger, knife', de: 'Dolch, Messer' },
    feather: { en: 'Feather, quill', de: 'Feder' },
    gloves: { en: 'Gloves, gauntlets, bracers', de: 'Handschuhe, Armschienen' },
    hammer: { en: 'Hammer, warhammer, maul, mace', de: 'Hammer, Kriegshammer, Streitkolben' },
    helmet: { en: 'Helmet, helm', de: 'Helm' },
    horn: { en: 'Horn', de: 'Horn' },
    instrument: { en: 'Lyre, lute, harp, instrument', de: 'Leier, Laute, Harfe, Instrument' },
    key: { en: 'Key', de: 'Schlüssel' },
    lantern: { en: 'Lantern, lamp, torch', de: 'Laterne, Lampe, Fackel' },
    letter: { en: 'Letter, note, invitation', de: 'Brief, Nachricht, Einladung' },
    map: { en: 'Map', de: 'Karte, Landkarte, Schatzkarte' },
    mask: { en: 'Mask', de: 'Maske' },
    orb: { en: 'Orb, crystal ball, sphere', de: 'Kugel, Kristallkugel, Sphäre' },
    poison: { en: 'Poison, venom', de: 'Gift' },
    potion: { en: 'Potion, elixir, philter, oil, flask, vial', de: 'Trank, Tränke, Elixier, Heiltrank, Öl, Phiole' },
    ring: { en: 'Ring', de: 'Ring' },
    rope: { en: 'Rope', de: 'Seil' },
    scroll: { en: 'Scroll, parchment, contract', de: 'Schriftrolle, Pergament, Vertrag' },
    shield: { en: 'Shield', de: 'Schild' },
    spear: { en: 'Spear, trident, javelin, lance, pike', de: 'Speer, Dreizack, Lanze, Wurfspeer' },
    staff: { en: 'Staff, quarterstaff', de: 'Stab, Stäbe, Kampfstab, Zauberstecken' },
    sword: { en: 'Sword, scimitar, rapier, blade', de: 'Schwert, Schwerter, Krummsäbel, Rapier, Klinge, Säbel' },
    wand: { en: 'Wand, rod, scepter', de: 'Zauberstab, Zauberstäbe, Rute, Zepter' },
    coins: { en: 'Coins, gold, silver, money', de: 'Münzen, Gold, Silber, Geld' },
    material: { en: 'Metal bar, ingot, iron, steel, mithral', de: 'Metallbarren, Barren, Eisen, Stahl, Mithral' },
    bone: { en: 'Bone, bones, tooth, fang', de: 'Knochen, Zahn, Reißzahn' },
    cloth: { en: 'Cloth, silk, fabric, linen', de: 'Stoff, Seide, Tuch, Leinen' },
    diamond: { en: 'Diamond', de: 'Diamant' },
    gems: {
      en: 'Gems, gem, ruby, emerald, crystal, jewel',
      de: 'Edelsteine, Edelstein, Rubin, Smaragd, Kristall, Juwel',
    },
    herbs: { en: 'Herbs, herb, plant, root', de: 'Kräuter, Kraut, Pflanze, Wurzel' },
    hide: { en: 'Hide, leather, pelt, fur, skin', de: 'Leder, Fell, Haut, Pelz' },
    ore: { en: 'Ore, stone, coal', de: 'Erz, Stein, Kohle' },
    wood: { en: 'Wood, timber, log', de: 'Holz, Balken' },
    anvil: { en: 'Anvil, tools', de: 'Amboss, Werkzeug' },
  },
  place: {
    fog: { en: 'Fog, mist, smoke', de: 'Nebel, Rauch' },
    burning: { en: 'Burning tree, forest fire', de: 'Brennender Baum, Waldbrand' },
    storm: { en: 'Lightning, storm, thunder', de: 'Blitz, Sturm, Gewitter' },
    lava: { en: 'Lava, magma', de: 'Lava, Magma' },
    ice: { en: 'Ice, snow, frost', de: 'Eis, Schnee, Frost' },
    barrier: { en: 'Barrier, protection', de: 'Barriere, Schutz' },
  },
} as const satisfies Record<IconGroup, Record<string, Words>>;

type KeysOf<T> = T extends unknown ? keyof T : never;
export type IconKey = KeysOf<(typeof WORDS)[IconGroup]>;

export interface Icon {
  key: IconKey;
  group: IconGroup;
  words: Record<Lang, string[]>;
}

const parted = (words: string): string[] => words.split(', ');

export const ICONS: readonly Icon[] = ICON_GROUPS.flatMap((group) =>
  (Object.entries(WORDS[group]) as [IconKey, Words][]).map(([key, { en, de }]) => ({
    key,
    group,
    words: { en: parted(en), de: parted(de) },
  })),
);

const BY_KEY = new Map<string, Icon>(ICONS.map((icon) => [icon.key, icon]));
export const isIconKey = (key: string): key is IconKey => BY_KEY.has(key);

/** The outline, for a 512 by 512 viewBox. */
export const pathOf = (key: IconKey): string => (paths as Record<string, string>)[key] ?? '';
export const iconName = (key: IconKey, lang: Lang): string => BY_KEY.get(key)?.words[lang][0] ?? key;

/** The icons a search finds, in both languages: a German game master may well type "wolf" or "sword". */
export function findIcons(query: string): Icon[] {
  const typed = query.trim().toLowerCase();
  if (!typed) return [...ICONS];
  return ICONS.filter(({ words }) => [...words.en, ...words.de].some((word) => word.toLowerCase().includes(typed)));
}

/**
 * The words of a name: runs of letters in any language.
 * Matches "Saber", "Toothed", "Tiger" in "Saber-Toothed Tiger 2"; doesn't match "2" or "+1".
 * Try it: https://regex101.com/?flags=gu&regex=%5Cp%7BL%7D%2B&testString=Saber-Toothed+Tiger+2
 */
const NAME_WORDS = /\p{L}+/gu;

/**
 * What a name says after its noun: "of Healing", "der Heilung".
 * Matches " of Fire" in "Ring of Fire"; doesn't match anything in "Fire Giant".
 * Try it: https://regex101.com/?flags=i&regex=%5Cs%28%3F%3Aof%7Cto%7Cfrom%7Cwith%7Cder%7Cdes%7Cvon%7Cvom%7Caus%7Cmit%7Czu%7Czum%7Czur%29%5Cs.*&testString=Ring+of+Fire
 */
const AFTER_NOUN = /\s(?:of|to|from|with|der|des|von|vom|aus|mit|zu|zum|zur)\s.*/i;

/** A word this short must stand alone: "rat" is in "wererat", but "ape" is in "landscape" as well. */
const SHORT = 3;
/** What stands before the word in a compound has at least this many letters: "Lang-schwert", not "st-ring". */
const COMPOUND = 3;

/** Endings of a plural or a genitive. German ones that change a vowel ("Äxte") are words of their own above. */
const ENDINGS = { en: ['', 's', 'es'], de: ['', 's', 'es', 'n', 'en', 'e'] } as const satisfies Record<Lang, string[]>;

/** How well a word of a name fits a word of an icon in that word's language: the letters that match, or 0. */
function fit(word: string, term: string, lang: Lang): number {
  const forms = ENDINGS[lang].map((ending) => term + ending);
  const compound =
    term.length > SHORT && forms.some((form) => word.endsWith(form) && word.length - form.length >= COMPOUND);
  return forms.includes(word) || compound ? term.length : 0;
}

/** How well a word of a name fits an icon: by the longest of its words that fits. */
const fitOf = (word: string, { words }: Icon): number =>
  Math.max(
    ...(['en', 'de'] as const).flatMap((lang) => words[lang].map((term) => fit(word, term.toLowerCase(), lang))),
  );

/** Among icons of these groups, the one a part of a name speaks of: its last word that names one, the noun. */
function iconIn(part: string, groups: readonly IconGroup[]): IconKey | null {
  const lower = part.toLowerCase();
  const icons = ICONS.filter((icon) => groups.includes(icon.group));
  const phrase = icons.find(({ words }) =>
    [...words.en, ...words.de].some((term) => term.includes(' ') && lower.includes(term.toLowerCase())),
  );
  if (phrase) return phrase.key;
  const words = lower.match(NAME_WORDS) ?? [];
  // "Giant" is a size in front ("Giant Weasel") and a creature at the end ("Fire Giant").
  const spoken = words.filter((word, i) => word !== 'giant' || i === words.length - 1);
  return spoken.reduceRight<IconKey | null>((found, word) => {
    if (found) return found;
    // The longest word wins: "seahorse" over "horse", "bugbear" over "bear".
    const best = icons
      .map((icon) => ({ key: icon.key, size: fitOf(word, icon) }))
      .reduce((a, b) => (b.size > a.size ? b : a));
    return best.size ? best.key : null;
  }, null);
}

/** The noun first ("Ring" in "Ring of the Ram"), then the rest ("Rats" in "Swarm of Rats"). */
const iconByName = (name: string, groups: readonly IconGroup[]): IconKey | null =>
  iconIn(name.replace(AFTER_NOUN, ''), groups) ?? iconIn(name, groups);

/** The creature types of the rules, each an icon of its own. */
const TYPES = [
  'undead',
  'beast',
  'fey',
  'dragon',
  'construct',
  'fiend',
  'monstrosity',
  'ooze',
  'plant',
  'elemental',
  'aberration',
  'giant',
  'celestial',
  'humanoid',
] as const satisfies readonly IconKey[];

/** The creature type in a kind as written, in either language: "Large Swarm of Tiny Beasts", "Mittelgroßer Untoter". */
function typeIn(kind: string): IconKey | null {
  const words = kind.toLowerCase().match(NAME_WORDS) ?? [];
  const named = (key: IconKey): boolean => words.some((word) => fitOf(word, BY_KEY.get(key)!) > 0);
  return TYPES.find(named) ?? null;
}

/** A creature's icon: what its name says it is, else a person's trade, else its type. */
export function monsterIcon(name: string, kind: string): IconKey {
  const type = typeIn(kind);
  const creature = iconByName(name, ['creature']);
  if (creature) return creature;
  const trade = !type || type === 'humanoid' ? iconByName(name, ['person']) : null;
  return trade ?? type ?? 'monstrosity';
}

/** A treasure's icon: what its name says it is, else its kind. */
export const treasureIcon = (name: string, kind: TreasureKind): IconKey =>
  kind === 'coins' ? 'coins' : (iconByName(name, ['thing']) ?? kind);
