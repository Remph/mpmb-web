import { describe, expect, it } from 'vitest';
import type { FeatInfo } from '../engine/origins.ts';
import { featNamed, featsOnOffer } from './feats.ts';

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
const initiate = feat('Magic Initiate', {
  choices: [
    { key: 'cleric', name: 'Cleric', text: 'Magic Initiate [Cleric]' },
    { key: 'druid', name: 'Druid', text: 'Magic Initiate [Druid]' },
  ],
});
const feats = [scores, alert, initiate];

describe('featNamed', () => {
  it('finds a feat by its name, and by a form of it', () => {
    expect(featNamed(feats, 'Alert')).toBe(alert);
    expect(featNamed(feats, 'Magic Initiate [Druid]')).toBe(initiate);
  });

  it('finds nothing for an empty line or a name MPMB does not have', () => {
    expect(featNamed(feats, '')).toBeUndefined();
    expect(featNamed(feats, 'Alerted')).toBeUndefined();
  });
});

describe('featsOnOffer', () => {
  it('leaves out what MPMB says is taken', () => {
    expect(featsOnOffer([feat('Alert', { taken: true }), scores], [])).toEqual([scores]);
  });

  it('leaves out a feat just written to a line, before MPMB says it is taken', () => {
    expect(featsOnOffer(feats, ['Alert', ''])).toEqual([scores, initiate]);
  });

  it('keeps a feat that may be taken again, and one with another form left', () => {
    expect(featsOnOffer(feats, ['Ability Score Improvement', 'Magic Initiate [Cleric]'])).toEqual(feats);
  });
});
