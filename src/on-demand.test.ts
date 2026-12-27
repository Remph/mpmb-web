import { describe, expect, it } from 'vitest';
import { OnDemand } from './on-demand.svelte.ts';

describe('a component loaded on demand', () => {
  it('is there after its first load, and is not read again', async () => {
    let reads = 0;
    const panel = new OnDemand(async () => ({ default: `panel ${++reads}` }));
    expect(panel.shown).toBeNull();
    await panel.load();
    await panel.load();
    expect(panel.shown).toBe('panel 1');
    expect(reads).toBe(1);
  });

  it('says that a load failed, and tries again the next time', async () => {
    let network = false;
    const panel = new OnDemand(async () => {
      if (!network) throw new Error('no network');
      return { default: 'panel' };
    });
    await expect(panel.load()).rejects.toThrow('no network');
    expect(panel.shown).toBeNull();
    network = true;
    await panel.load();
    expect(panel.shown).toBe('panel');
  });
});
