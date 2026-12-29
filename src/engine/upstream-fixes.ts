// Bugs in MPMB's own scripts that Acrobat has too, mended in the realm after the scripts have loaded, so
// MPMB's files stay unchanged and a new upstream release drops in (see the private repo's docs/upstream.md).
// Each fix rewrites one function's source and loads it again in its place. An edit runs only while its faulty
// text is still there: once MPMB fixes a bug, its edit here does nothing.

import type { Realm } from './realm.ts';

interface UpstreamEdit {
  /** The faulty text; global, so every place is mended. */
  find: RegExp;
  replace: string;
}

export interface UpstreamFix {
  /** The global function the bugs are in. */
  name: string;
  edits: readonly UpstreamEdit[];
}

/**
 * The arguments for a `replace` on a feature's text, already escaped for a RegExp, that make the book in its first
 * line optional: "#◆ Rage# \(Barbarian 1, SRD'24 28\)" then matches with any book and with none. A note without an
 * origin has only the book there: "#◆ Tenets of the Oath of Devotion# \(SRD'24 56\)". Other texts stay as they are.
 */
const ANY_BOOK = String.raw`/^(#\u25C6 [^\r\n]+?# \\\()([^()\r\n]+?)(?:, [^,()\r\n]*)?\\\)/, function (all, name, origin) {
			for (var src in SourceList) {
				if (origin.replace(/ \d+$/, "") === SourceList[src].abbreviation) return name + "[^\\r\\n]*?\\)";
			}
			return name + origin + "(?:, [^\\r\\n]*?)?\\)";
		}`;

// Earlier fixes (v24.2.0, ApplyWildshape: `pop.` for `prop.`, and the Perception field name without its dot) were
// fixed upstream in 6e52aba and dropped with that update.
export const UPSTREAM_FIXES: readonly UpstreamFix[] = [
  {
    // When ApplyWeapon recalculates an attack row (isReCalc, from ReCalcWeapons), it reads the weight back from the
    // sheet, which is already in the sheet's unit. Only a recalculation may leave that number as it is, which also
    // keeps one typed in. ReCalcWeapons runs on every import (sheet update, other sheet types) and on level and feat
    // changes, in Acrobat too.
    name: 'ApplyWeapon',
    edits: [
      {
        // v24.2.2 leaves the weight alone whenever the number is the same, for a new weapon too: on a metric sheet a
        // Longsword (3 lb) picked where a Halberd (3 kg) was stayed at 3 kg instead of 1.5.
        find: /if \(fields\[weaKey\] == What\(keyFld\)\) continue;/g,
        replace: 'if (isReCalc && fields[weaKey] == What(keyFld)) continue;',
      },
      {
        // Up to v24.2.1 (and the 2014 sheet) every recalculation converted it from pounds to kilograms again: a
        // Halberd's 3 kg, then 1.5, then 0.75. The same line goes in there.
        find: /(?<=case "Weight":\s+)(?=var massMod\b)/g,
        replace: 'if (isReCalc && fields[weaKey] == What(keyFld)) continue;\n\t\t\t\t\t',
      },
    ],
  },
  {
    // v24.2.2: when a magic item goes, processAddShield takes its shield off only if CurrentShield.field names it.
    // MPMB fills that variable when the shield field changes, but not when a sheet opens (getDynamicFindVariables
    // finds the armour, not the shield), so after reopening a character the shield stayed on for good. It now
    // looks at the field itself.
    name: 'processAddShield',
    edits: [
      {
        find: /CurrentShield\.field\.indexOf\(shield\[0\]\.toLowerCase\(\)\)/g,
        replace: 'What("AC Shield Bonus Description").toLowerCase().indexOf(shield[0].toLowerCase())',
      },
    ],
  },
  {
    // v24.2.2: MPMB finds a feature it wrote into Class Features (or Notes) by its whole first line, book and page
    // included: "◆ Rage (Barbarian 1, SRD'24 28)". That names the first of the player's books that has the feature, so
    // once an add-on script brings another book (or a book is switched off) MPMB looks for "(Barbarian 1, PHB'24 51)",
    // finds nothing, and the old text stays: the Barbarian's features under a Bard, a feature above a lowered level,
    // last level's numbers. The book no longer counts (ANY_BOOK). A removal takes every copy, because the missed
    // text could also end up on the sheet twice. Not so for a companion's traits, which come through here too ("##◆
    // Multiattack##"): two of one name are two traits, for different levels.
    name: 'applyClassFeatureText',
    edits: [
      {
        find: /var sJustLine = RegExp\(sEscaped \+ "\.\*", "i"\);/g,
        replace: `sEscaped = sEscaped.replace(${ANY_BOOK});\n\t\tvar sJustLine = RegExp(sEscaped + ".*", "i");`,
      },
      {
        find: /fldTxt\.replace\(oldRx\.full, ""\)/g,
        replace: 'fldTxt.replace(RegExp(oldRx.full.source, /^#\\u25C6 /.test(oldTxtA[0]) ? "gi" : "i"), "")',
      },
    ],
  },
  {
    // The same for the texts MPMB puts on the notes pages and compares as a whole ("◆ Expanding and Replacing a
    // Spellbook (Wizard 1, SRD'24 78)"): they stayed after the class went, or were added a second time.
    name: 'getCompareRegex',
    edits: [
      {
        find: /inputString\.RegEscape\(\)/g,
        replace: `inputString.RegEscape().replace(${ANY_BOOK})`,
      },
    ],
  },
  {
    // v24.2.2: a feature's own armour goes with the feature only if MPMB knows it as the armour worn. It takes
    // "Unarmored Defense (Con)" and "(Wis)" for plain "unarmored", so after a Barbarian or a Monk became something
    // else, their AC stayed. The armour field's text counts now. The field is emptied as if by the player, not reset:
    // a reset leaves the AC that came with the armour.
    name: 'processArmorOptions',
    edits: [
      {
        find: /if \(CurrentArmour\.known === newName\) tDoc\.resetForm\(\["AC Armor Description"\]\);/g,
        replace:
          'if (CurrentArmour.known === newName || What("AC Armor Description").toLowerCase() === itemArr[i].name.toLowerCase()) Value("AC Armor Description", "");',
      },
    ],
  },
];

/** Applies the fixes whose faulty text is still in the loaded scripts; returns the names of those it applied. */
export function applyUpstreamFixes(realm: Realm, fixes: readonly UpstreamFix[] = UPSTREAM_FIXES): string[] {
  const applied: string[] = [];
  for (const fix of fixes) {
    const fn = realm.global[fix.name];
    if (typeof fn !== 'function') continue;
    const source = Function.prototype.toString.call(fn);
    // replace() starts a global RegExp from the beginning each time, so the edits can share their RegExps.
    const mended = fix.edits.reduce((text, edit) => text.replace(edit.find, () => edit.replace), source);
    if (mended === source) continue;
    // A function declaration evaluated in the realm's global scope replaces the global of that name, and the
    // field scripts look the function up by name each time they run, so they get the mended one.
    realm.evaluate(mended, `upstream-fix ${fix.name}`);
    applied.push(fix.name);
  }
  return applied;
}
