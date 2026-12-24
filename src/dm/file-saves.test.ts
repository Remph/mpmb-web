// When the game master is reminded to save a campaign as a file, and how long ago the last one was.
import { describe, expect, it } from 'vitest';
import { daysAgo, fileDue, isFileSave, withChange, withFile, type FileSaves } from './file-saves.ts';

const NOW = new Date('2026-12-24T12:00:00Z');
const OLD = '2026-12-12T12:00:00.000Z';
const YESTERDAY = '2026-12-23T12:00:00.000Z';

describe('the reminder', () => {
  const campaign = { created: OLD };

  it('comes for a campaign without a file once it is some days old', () => {
    expect(fileDue(campaign, undefined, NOW)).toBe(true);
    expect(fileDue({ created: YESTERDAY }, undefined, NOW)).toBe(false);
  });

  it('comes for changes since an old file, not since a new one and not without a change', () => {
    expect(fileDue(campaign, { saved: OLD, changed: true }, NOW)).toBe(true);
    expect(fileDue(campaign, { saved: YESTERDAY, changed: true }, NOW)).toBe(false);
    expect(fileDue(campaign, { saved: OLD, changed: false }, NOW)).toBe(false);
  });
});

describe('what is kept per campaign', () => {
  const files: FileSaves = { bell: { saved: OLD, changed: false }, mail: { saved: YESTERDAY, changed: false } };

  it('is a change in one campaign, or in all of them', () => {
    expect(withChange(files, 'bell')).toEqual({ ...files, bell: { saved: OLD, changed: true } });
    expect(Object.values(withChange(files, null)).map(({ changed }) => changed)).toEqual([true, true]);
  });

  it('stays the same object when a change says nothing new', () => {
    const once = withChange(files, 'bell');
    expect(withChange(once, 'bell')).toBe(once);
    expect(withChange(files, 'never saved')).toBe(files);
  });

  it('is the newest file, also when an older one is loaded', () => {
    expect(withFile(files, 'mail', { saved: OLD, changed: true })['mail']).toEqual({ saved: YESTERDAY, changed: true });
    expect(withFile(files, 'bell', { saved: YESTERDAY, changed: false })['bell']?.saved).toBe(YESTERDAY);
    expect(withFile({}, 'new', { saved: OLD, changed: false })).toEqual({ new: { saved: OLD, changed: false } });
  });

  it('is never a day still to come: a clock that was ahead would put the reminder off until then', () => {
    const AHEAD = '2027-12-24T12:00:00.000Z';
    const today = { saved: NOW.toISOString(), changed: false };
    expect(withFile(files, 'mail', { saved: AHEAD, changed: false }, NOW)['mail']).toEqual(today);
    expect(withFile({ mail: { saved: AHEAD, changed: true } }, 'mail', today, NOW)['mail']).toEqual(today);
  });

  it('is only what was stored whole', () => {
    expect(isFileSave({ saved: OLD, changed: true })).toBe(true);
    expect([{ saved: 'soon', changed: true }, { saved: OLD }, null, OLD].some(isFileSave)).toBe(false);
  });
});

describe('how long ago', () => {
  // Local times, as the days are the calendar's.
  const evening = new Date('2026-12-24T23:30:00');
  const ago = (at: string, locale = 'en') => daysAgo(new Date(at).toISOString(), locale, evening);

  it('counts the days of the calendar', () => {
    expect(ago('2026-12-24T00:10:00')).toBe('today');
    expect(ago('2026-12-23T23:50:00')).toBe('yesterday');
    expect(ago('2026-12-12T20:00:00')).toBe('12 days ago');
    expect(ago('2026-12-12T20:00:00', 'de')).toBe('vor 12 Tagen');
  });

  it('is never in the future', () => {
    expect(ago('2026-12-26T20:00:00')).toBe('today');
  });
});
