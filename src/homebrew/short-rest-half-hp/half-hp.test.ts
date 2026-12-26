import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../../test/characters.ts';
import { withValues } from '../../../test/fields.ts';
import { readHitPoints } from '../../play/read.ts';
import { viewsOf } from '../../worker/views.ts';
import { halfHpBack } from './half-hp.ts';

const paladin = viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc);
const max = readHitPoints(paladin).max!;
const NOTHING = { values: {}, untick: [] };

describe('half the hit points on a short rest', () => {
  it('gives back half the maximum, never above it', () => {
    const hurt = withValues(paladin, { 'HP Current': '10' });
    expect(halfHpBack(hurt)).toEqual({ values: { 'HP Current': String(10 + Math.floor(max / 2)) }, untick: [] });
    // Full again: MPMB's sheet leaves the field empty.
    expect(halfHpBack(withValues(paladin, { 'HP Current': String(max - 3) })).values).toEqual({ 'HP Current': '' });
    expect(halfHpBack(paladin)).toEqual(NOTHING);
  });

  it('starts the death saves over when it brings somebody back above 0', () => {
    const dying = withValues(paladin, { 'HP Current': '0', 'Death Save Fail1': 'Yes' });
    expect(halfHpBack(dying).untick).toEqual(['Death Save Fail1']);
    // Not for somebody who was up all along.
    expect(halfHpBack(withValues(dying, { 'HP Current': '10' })).untick).toEqual([]);
  });

  it('stops at the normal maximum while the maximum is raised (Aid)', () => {
    // An empty field would mean full, at the raised maximum.
    const aided = withValues(paladin, { 'HP Max Current': String(max + 5), 'HP Current': String(max / 2) });
    expect(readHitPoints(aided).raised).toBe(max + 5);
    expect(max % 2).toBe(0);
    expect(halfHpBack(aided).values).toEqual({ 'HP Current': String(max) });
  });
});
