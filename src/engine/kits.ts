// Starting equipment for the guide's "Armour & weapons" step: the kits MPMB knows for the character's first class
// (`startingEquipment`, options A, B …) and its background (one kit; the 2024 rules' other choice, 50 GP, has no item
// in MPMB's menu, so the app adds that gold itself). Taking one runs MPMB's own item of the Inventory tab's "+ Pack or
// starting equipment" menu (MakeInventoryMenu, InventoryOptions in Functions1.js), so MPMB fills in the gear and the
// page-1 armour and weapons.
import { parseNumber } from './af.ts';

interface KitItem {
  name: string;
  /** How many: 1 when MPMB gives none. */
  amount: number;
}

export interface KitOption {
  /** What goes into the equipment section, a pack's name first. */
  items: KitItem[];
  /** Gold pieces. */
  gold: number;
  /** The answer for MPMB's equipment menu (its cReturn): everything the option holds, the 1st page's gear too. */
  answer: string;
}

export interface Kits {
  /** The first class's options, A first; null without a class or without MPMB's data for it. */
  classKits: { name: string; options: KitOption[] } | null;
  /** The background's kit; null without a background or without MPMB's data for it. */
  backgroundKit: { name: string; kit: KitOption } | null;
}

/** The 2024 rules' gold instead of a background's kit (the same for every background of the SRD 5.2.1). */
export const BACKGROUND_GOLD = 50;

/**
 * The gold field's text with the background's gold added: a decimal comma stays one, and a text that is no number keeps
 * what it says.
 */
export function withBackgroundGold(text: string): string {
  const now = text.trim();
  if (!now) return String(BACKGROUND_GOLD);
  const gold = parseNumber(now);
  if (gold === null) return `${now} + ${BACKGROUND_GOLD}`;
  // To the copper, or 12.35 + 50 could come out with a long tail of digits.
  const COPPER_DIGITS = 2;
  const sum = String(Number((gold + BACKGROUND_GOLD).toFixed(COPPER_DIGITS)));
  return now.includes(',') ? sum.replace('.', ',') : sum;
}

/**
 * Runs in the sheet: the kits as MPMB's menu offers them. The answer is the menu's most complete entry for the
 * option: "Both of the above: all Rogue's (A) gear" (equipment section and 1st page), or the one part it has. ES5.
 */
export const KITS_SCRIPT = `(function () {
  var items = function (kit) {
    var out = [];
    if (kit.pack && PacksList[kit.pack]) out.push({ name: String(PacksList[kit.pack].name), amount: 1 });
    var add = function (list) {
      for (var i = 0; list && i < list.length; i++) {
        out.push({ name: String(list[i][0]), amount: Number(list[i][1]) || 1 });
      }
    };
    add(kit.equipleft);
    add(kit.equipright);
    return out;
  };
  var parts = function (kit) {
    var equipment = !!(kit.pack || kit.equipleft || kit.equipright || kit.gold);
    var first = !!kit.equip1stPage;
    return equipment && first ? 'equipment_1stpage' : equipment ? 'equipment' : first ? '1stpage' : '';
  };
  var out = { classKits: null, backgroundKit: null };
  var main = classes.primary && CurrentClasses[classes.primary];
  if (main && main.startingEquipment) {
    var many = isArray(main.startingEquipment);
    var list = many ? main.startingEquipment : [main.startingEquipment];
    var options = [];
    for (var i = 0; i < list.length; i++) {
      var which = parts(list[i]);
      if (!which) continue;
      options.push({ items: items(list[i]), gold: Number(list[i].gold) || 0,
        answer: 'primaryclass#' + which + (many ? '#' + i : '') });
    }
    if (options.length) out.classKits = { name: String(main.name), options: options };
  }
  var bg = CurrentBackground;
  if (bg && bg.known && parts(bg)) {
    out.backgroundKit = { name: String(bg.name),
      kit: { items: items(bg), gold: Number(bg.gold) || 0, answer: 'background#' + parts(bg) } };
  }
  return JSON.stringify(out);
})()`;

/**
 * MPMB's own item names as a short list: a pack without its price ("Burglar's pack (16 gp)"), a container
 * without its ", with:" ("Quiver, with:"), a count after the name ("Dagger ×2"), the gold last ("8 GP").
 * Try them: https://regex101.com/?regex=%5Cs*%5C%28%5B%5Cd.%2C%5D%2B%5Cs*gp%5C%29%24%7C%2C%5Cs*with%3A%24&flags=i&testString=Burglar%27s%20pack%20%2816%20gp%29
 * (matches " (16 gp)" at the end and ", with:" at the end; leaves "Thieves' tools" alone).
 */
const PRICE_OR_WITH = /\s*\([\d.,]+\s*gp\)$|,\s*with:$/i;

/**
 * MPMB's mark for an item inside the container before it: matches the "- " of "- Arrows", not "Half-plate".
 * Try it: https://regex101.com/?regex=%5E-%5Cs%2B&testString=-%20Arrows
 */
const INSIDE = /^-\s+/;

export function kitLine(kit: KitOption, gold: string): string {
  const named = kit.items.map(({ name, amount }) => {
    const bare = name.replace(INSIDE, '').replace(PRICE_OR_WITH, '');
    return amount > 1 ? `${bare} ×${amount}` : bare;
  });
  return [...named, ...(kit.gold ? [`${kit.gold} ${gold}`] : [])].join(', ');
}
