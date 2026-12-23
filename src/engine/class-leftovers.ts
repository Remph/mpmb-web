// Puts right what MPMB left in the "Class Features" text before its search for a feature was mended (see
// applyClassFeatureText in upstream-fixes.ts): features of a class the character no longer has, features above a
// lowered level, the same feature twice, and numbers of an earlier level.
//
// It only touches text MPMB itself writes. A feature counts as MPMB's when its whole text, without the book in its
// first line, is what MPMB writes for that feature at some level; one changed by a single letter is the player's and
// stays.
import type { Engine } from './engine.ts';

/** Runs in the sheet, next to MPMB's scripts: ES5. Returns how many features it removed or rewrote. */
const TIDY_CLASS_FEATURES_SCRIPT = String.raw`(function () {
  if (CurrentVars.manual.classes) return 0;
  // The kept older sheet has carriage returns between the lines and searches by them.
  var stored = What("Class Features");
  var lineBreak = /\r/.test(stored) ? "\r" : "\n";
  var before = stored.replace(/\r\n?/g, "\n");
  if (before.indexOf("#\u25C6 ") === -1) return 0;
  var known = classes.known;

  // As MPMB cuts the text (applyClassFeatureText): a feature ends at an empty line or the next one's first line.
  var blocks = [];
  var lines = before.split("\n");
  for (var i = 0; i < lines.length; i++) {
    var last = blocks[blocks.length - 1];
    if (last && last.feature && !/^(\s*$|#|\u25C6)/.test(lines[i])) last.lines.push(lines[i]);
    else blocks.push({ lines: [lines[i]], feature: /^#\u25C6 /.test(lines[i]) });
  }
  // The first line's book and page don't count: "(Barbarian 1, SRD'24 28)" is "(Barbarian 1)".
  var plain = function (text) {
    return text.replace(/^(#\u25C6 [^\n]+?# \([^()\n]+?)(?:, [^,()\n]*)?\)/, "$1)").replace(/\s+$/, "");
  };

  // What MPMB writes for a feature at a level, asked of its own ParseClassFeature.
  var write = function (it, level, choice) {
    var texts = GetLevelFeatures(it.obj, level, choice, "", "");
    if (!texts.Display) return "";
    classes.known = {};
    classes.known[it.cl] = { name: it.cl, level: level, subclass: it.sub };
    try {
      return ParseClassFeature(it.cl, it.prop, level, false, choice, texts)[1].replace(/\r\n?/g, "\n").replace(/^\n+/, "");
    } finally {
      classes.known = known;
    }
  };

  // The feature's text as it belongs on this character now, or "" when the character doesn't have it. A subclass can
  // bring its own version of a class feature ("cunning strike"), so the class's current version counts for those;
  // its own features ("subclassfeature3") go with the subclass.
  var now = function (it) {
    var own = known[it.cl];
    var obj = own && CurrentClasses[it.cl].features[it.prop];
    if (!obj || own.level < obj.minlevel) return "";
    if (it.sub && own.subclass !== it.sub && !ClassList[it.cl].features[it.prop]) return "";
    var choice = GetFeatureChoice("classes", it.cl, it.prop, false) || obj.defaultChoice || "";
    return write({ cl: it.cl, sub: own.subclass, prop: it.prop, obj: obj }, own.level, choice.toLowerCase());
  };

  // Whether MPMB writes this text for the feature, at any level and with any choice.
  var writes = function (it, text) {
    var choices = [""].concat(it.obj.choices || []);
    for (var c = 0; c < choices.length; c++) {
      for (var level = it.obj.minlevel; level <= 20; level++) {
        if (plain(write(it, level, choices[c].toLowerCase())) === text) return true;
      }
    }
    return false;
  };

  // The feature a text is, by the class and level in its first line, or null when MPMB didn't write it. Subclasses
  // share texts, so a feature the character has goes before one it doesn't have.
  var find = function (text) {
    var place = text.match(/^#\u25C6 [^\n]+?# \(([^()\n]+?) (\d+)\)/);
    var gone = null;
    if (!place) return null;
    for (var cl in ClassList) {
      var lists = [["", ClassList[cl]]];
      var subs = ClassList[cl].subclasses[1];
      for (var s = 0; s < subs.length; s++) if (ClassSubList[subs[s]]) lists.push([subs[s], ClassSubList[subs[s]]]);
      for (var l = 0; l < lists.length; l++) {
        var list = lists[l][1];
        var names = [ClassList[cl].nameShort || ClassList[cl].name, list.subnameShort || list.subname];
        if (names.indexOf(place[1]) === -1) continue;
        for (var prop in list.features) {
          var it = { cl: cl, sub: lists[l][0], prop: prop, obj: list.features[prop] };
          if (!it.obj || it.obj.minlevel !== Number(place[2]) || !writes(it, text)) continue;
          it.wanted = now(it);
          if (it.wanted) return it;
          if (!gone) gone = it;
        }
      }
    }
    return gone;
  };

  var changed = 0;
  var right = {}; // by feature, the block that stays
  var found = [];
  for (var b = 0; b < blocks.length; b++) {
    if (!blocks[b].feature) continue;
    var text = plain(blocks[b].lines.join("\n"));
    var it = find(text);
    if (!it) continue;
    var key = it.cl + "|" + it.prop;
    found.push({ block: blocks[b], key: key, wanted: it.wanted });
    if (it.wanted && plain(it.wanted) === text && !right[key]) right[key] = blocks[b];
  }
  for (var f = 0; f < found.length; f++) {
    var one = found[f];
    if (right[one.key] === one.block) continue;
    changed++;
    if (one.wanted && !right[one.key]) {
      right[one.key] = one.block;
      one.block.lines = one.wanted.split("\n");
    } else {
      one.block.lines = [];
    }
  }
  if (!changed) return 0;
  var after = [];
  for (var k = 0; k < blocks.length; k++) after = after.concat(blocks[k].lines);
  Value("Class Features", after.join("\n").replace(/^\n+/, "").replace(/\n/g, lineBreak));
  return changed;
})()`;

export const tidyClassFeatures = (engine: Engine): number => Number(engine.evaluate(TIDY_CLASS_FEATURES_SCRIPT));
