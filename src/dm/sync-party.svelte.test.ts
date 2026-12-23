// The names from Sync as this browser keeps them: the last ones stay while the service can't be asked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newCampaign, withSync } from './campaign.ts';
import type { Campaign } from '../sync/api.ts';

const KEY = 'mpmb-web.dm-sync-party';
const WREN = { name: 'Wren', player: 'Bram' };
const PIP = { name: 'Pip', player: 'Cora' };
const campaign = (id: number, characters?: Campaign['characters']): Campaign => ({
  id,
  name: 'Ashfall',
  group: 'Thursday group',
  gm: 'Mara',
  leads: true,
  players: ['Bram', 'Cora'],
  ...(characters ? { characters } : {}),
});
const linked = withSync(newCampaign('', new Date(0), ['Mira']), { id: 3, name: 'Ashfall' });

let kept: Map<string, string>;
/** Fresh modules, as after a reload; what the browser kept stays. */
const opened = async () => {
  vi.resetModules();
  return (await import('./sync-party.svelte.ts')).syncParty;
};

beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the party from Sync', () => {
  it('is kept for the next visit, and follows the service', async () => {
    const first = await opened();
    expect(first.names(linked)).toEqual(['Mira']);
    first.take([campaign(3, [WREN, PIP]), campaign(4, [])]);
    expect(first.names(linked)).toEqual(['Wren', 'Pip', 'Mira']);

    const second = await opened();
    expect(second.names(linked)).toEqual(['Wren', 'Pip', 'Mira']);
    expect(second.players(3)).toEqual({ Wren: 'Bram', Pip: 'Cora' });
    second.take([campaign(3, [PIP])]);
    expect(second.names(linked)).toEqual(['Pip', 'Mira']);
    // Everyone left: that is an answer too.
    second.take([campaign(3, [])]);
    expect(second.names(linked)).toEqual(['Mira']);
  });

  it('keeps the last names when the service names none: an older one, or a campaign no longer led', async () => {
    const party = await opened();
    party.take([campaign(3, [WREN])]);
    party.take([campaign(3)]);
    party.take([]);
    expect(party.names(linked)).toEqual(['Wren', 'Mira']);
  });

  it('takes names from a file only where the service has said nothing yet', async () => {
    const party = await opened();
    party.fill(3, [WREN]);
    expect(party.names(linked)).toEqual(['Wren', 'Mira']);
    party.fill(3, [PIP]);
    expect(party.names(linked)).toEqual(['Wren', 'Mira']);
  });

  it('gives a name two players use to the one the party shows', async () => {
    const party = await opened();
    party.take([campaign(3, [WREN, { name: 'Wren', player: 'Cora' }])]);
    expect(party.members(linked)[0]).toMatchObject({ name: 'Wren', player: 'Bram' });
    expect(party.players(3)).toEqual({ Wren: 'Bram' });
  });

  it('keeps what another tab stored meanwhile', async () => {
    const one = await opened();
    const two = await opened();
    one.take([campaign(4, [PIP])]);
    two.take([campaign(3, [WREN])]);
    const next = await opened();
    expect(next.players(3)).toEqual({ Wren: 'Bram' });
    expect(next.players(4)).toEqual({ Pip: 'Cora' });
  });

  it('starts empty from what it cannot read', async () => {
    for (const broken of ['{', '7', 'null', '{"3":7}', '{"3":[{"player":"Bram"},4]}']) {
      kept.set(KEY, broken);
      expect((await opened()).names(linked)).toEqual(['Mira']);
    }
  });
});
