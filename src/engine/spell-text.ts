// Every spell in MPMB's SpellsList with its full text, for the game master's stat blocks: a monster's spells are read
// where they stand. The Build screen reads its spells another way (spells.ts), for one character and its sources.

/** One spell as a stat block's reader needs it, in MPMB's own words and units (feet). */
export interface ListedSpell {
  name: string;
  /** Another name MPMB knows it by: the SRD's "Acid Arrow" for "Melf's Acid Arrow". */
  alt: string;
  /** 0 for cantrips. */
  level: number;
  /** The school's full name ("Evocation"). */
  school: string;
  /** MPMB's short casting time: "Act", "Bns", "React", "1 min" … */
  time: string;
  range: string;
  /** "V,S,M", with MPMB's marks for a costly ("†") or used up ("ƒ") material. */
  components: string;
  /** Without "Conc, ", which is `concentration`. */
  duration: string;
  concentration: boolean;
  /** The saving throw's ability as MPMB writes it ("Dex"), or empty. */
  save: string;
  /** The rules text as MPMB formats it: a paragraph a line, tables with tabs, ***bold*** marks. */
  text: string;
  /** An add-on script brought it. */
  added: boolean;
}

/**
 * Runs in the sheet and returns every spell of the list as JSON (ListedSpell[]). ES5, next to MPMB's scripts. One that a
 * script wrote wrongly is left out, so the others stay usable.
 */
export const ALL_SPELLS_SCRIPT = `(function () {
  var out = [];
  for (var key in SpellsList) {
    try {
      var s = SpellsList[key];
      if (!s || !s.name) continue;
      var full = s.descriptionFull || s.description;
      var duration = String(s.duration || "");
      out.push({
        name: String(s.name), alt: String(s.nameAlt || ""), level: Number(s.level) || 0,
        school: String((spellSchoolList && spellSchoolList[s.school]) || s.school || ""),
        time: String(s.time || ""), range: String(s.range || ""), components: String(s.components || ""),
        duration: duration.replace(/^Conc,\\s*/i, ""), concentration: /conc/i.test(duration),
        save: String(s.save || ""), text: full ? String(formatDescriptionFull(full, true)) : "",
        added: !Base_SpellsList[key]
      });
    } catch (e) {}
  }
  return JSON.stringify(out);
})()`;

export function readAllSpells(json: unknown): ListedSpell[] {
  if (typeof json !== 'string') throw new Error('The sheet gave no spells');
  return JSON.parse(json) as ListedSpell[];
}
