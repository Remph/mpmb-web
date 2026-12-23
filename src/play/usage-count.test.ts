import { describe, expect, it } from 'vitest';
import { usageCount } from './usage-count.ts';

describe('usageCount', () => {
  it('takes the number out of its note', () => {
    expect(usageCount('2× per Long Rest')).toEqual({ before: '', count: 2, after: 'per Long Rest' });
    expect(usageCount('regain 1/SR, 3× per Long Rest')).toEqual({
      before: 'regain 1/SR, ',
      count: 3,
      after: 'per Long Rest',
    });
  });

  it('leaves alone what counts nothing, or too much for dots', () => {
    for (const text of [
      '40 HP pool, replenishes after a Long Rest',
      '1d6× per Day',
      '0× per Day',
      '20× per Long Rest',
      '',
    ])
      expect(usageCount(text), text).toBeNull();
  });
});
