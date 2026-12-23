import { describe, expect, it } from 'vitest';
import type { FeatInfo } from '../engine/origins.ts';
import { featInLine, featsOnOffer } from './feats.ts';

const feat = (name: string, more: Partial<FeatInfo> = {}): FeatInfo => ({
  key: name.toLowerCase(),
  name,
  source: "SRD'24 87",
  type: 'origin',
  prerequisite: '',
  meets: null,
  description: '',
  full: '',
  choices: [],
  taken: false,
  repeats: false,
  ...more,
});

const alert = feat('Alert');
const scores = feat('Ability Score Improvement', { repeats: true });
const form = (feat: string, name: string) => ({ key: name.toLowerCase(), name, text: `${feat} [${name}]` });
const grappler = feat('Grappler', { choices: [form('Grappler', 'Strength'), form('Grappler', 'Dexterity')] });
const initiate = feat('Magic Initiate', {
  repeats: true,
  choices: [form('Magic Initiate', 'Cleric'), form('Magic Initiate', 'Druid')],
});
const feats = [scores, alert, grappler, initiate];

describe('featInLine', () => {
  it('finds a feat by its name, and by a form of it, before MPMB knows it', () => {
    expect(featInLine(feats, 'Alert', '')).toBe(alert);
    expect(featInLine(feats, 'Magic Initiate [Druid]', '')).toBe(initiate);
  });

  it('goes by the line when MPMB still knows the feat that stood there before', () => {
    expect(featInLine(feats, 'Alert', 'grappler')).toBe(alert);
  });

  it('takes the one MPMB knows when two feats share the name', () => {
    const older = feat('Alert', { key: 'alert older', source: 'P 165' });
    expect(featInLine([older, alert], 'Alert', 'alert')).toBe(alert);
    expect(featInLine([alert, older], 'Alert', 'alert older')).toBe(older);
  });

  it('takes the one MPMB knows when the line names it in another way', () => {
    expect(featInLine(feats, 'alert (background)', 'alert')).toBe(alert);
    // A form that is taken is no longer among the feat's choices.
    expect(featInLine(feats, 'Magic Initiate [Wizard]', 'magic initiate')).toBe(initiate);
  });

  it('finds nothing for a name MPMB does not have', () => {
    expect(featInLine(feats, 'Alerted', '')).toBeUndefined();
  });
});

describe('featsOnOffer', () => {
  it('leaves out what MPMB says is taken', () => {
    expect(featsOnOffer([feat('Alert', { taken: true }), scores], [])).toEqual([scores]);
  });

  it('leaves out a feat just written to a line, before MPMB says it is taken', () => {
    expect(featsOnOffer(feats, ['Alert', ''])).toEqual([scores, grappler, initiate]);
  });

  it('leaves out one just written in one of its forms', () => {
    expect(featsOnOffer(feats, ['Grappler [Strength]'])).toEqual([scores, alert, initiate]);
  });

  it('keeps a feat that may be taken again, in a form or without', () => {
    expect(featsOnOffer(feats, ['Ability Score Improvement', 'Magic Initiate [Cleric]'])).toEqual(feats);
  });
});
