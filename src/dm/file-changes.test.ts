// What loading a campaign file would replace: only what is really different counts, so a copy of what is here loads
// without a question, and an older one names what it would write over.
/* eslint-disable ts-patterns/no-magic-numbers -- the lengths and counts the tests need */
import { describe, expect, it } from 'vitest';
import { newCampaign, type DmCampaign } from './campaign.ts';
import { newEncounter } from './encounter.ts';
import { changesIn, holdsMore, isEmpty, joinedWith, withoutMonsters, type Here } from './file-changes.ts';
import { fileText, readFile, type LoadedFile } from './file.ts';
import type { Monster } from './monster.ts';
import { parseStatBlock, templateText } from './parse.ts';
import { aboutPage, newPart, newSession, withPart } from './session.ts';

const NOW = new Date('2026-12-16T18:00:00Z');
const LATER = new Date('2026-12-23T18:00:00Z');
const { monster: block } = parseStatBlock(templateText());
const warden: Monster = { id: 'own:warden', source: 'own', ...block, name: 'Bell Warden' };
const eel: Monster = { ...warden, id: 'own:eel', name: 'Grave Eel' };
const bell: DmCampaign = newCampaign('The Drowned Bell', NOW, ['Mira']);
const session = newSession('Session 1', 'Notes', NOW, bell.id);
const mill = { ...newEncounter('enc:mill', 'The mill', NOW, bell), notes: 'Flour.' };
const about = { ...aboutPage(bell.id), parts: [newPart('People')] };

const here: Here = {
  open: bell,
  campaigns: [bell],
  encounters: [mill],
  sessions: [session, about],
  monsters: [warden, eel],
  pictures: { [warden.id]: 'icon:bell' },
};
const saved = (from: Here = here): LoadedFile => {
  const file = readFile(fileText(from.open, from.encounters, from.sessions, from.monsters, from.pictures, [], NOW));
  if (typeof file === 'string') throw new Error(file);
  return file;
};
const changed = (file: LoadedFile, now: Here) => changesIn(file, joinedWith(file, now), now);

describe('what a campaign file would replace', () => {
  it('is never the loot a fight left here, which no file knows of', () => {
    const left = [
      { id: 't', name: 'Bell', kind: 'magic' as const, count: 1, source: '', sent: false, fight: 'fight:1' },
    ];
    const now = { ...here, encounters: [{ ...mill, left }] };
    expect(isEmpty(changed(saved(now), now))).toBe(true);
    expect(joinedWith(saved(), now).encounters[0]?.left).toEqual(left);
  });

  it('is nothing when it holds what is here, whatever was opened and saved since', () => {
    const touched = { ...here, encounters: [{ ...mill, changed: LATER.toISOString() }] };
    expect(isEmpty(changed(saved(), here))).toBe(true);
    expect(isEmpty(changed(saved(), touched))).toBe(true);
  });

  it('is nothing on a device that has none of it', () => {
    const empty = newCampaign('', LATER);
    const nothing = { open: empty, campaigns: [empty], encounters: [], sessions: [], monsters: [], pictures: {} };
    expect(isEmpty(changed(saved(), nothing))).toBe(true);
  });

  it('is each thing that was written on since', () => {
    const now: Here = {
      ...here,
      campaigns: [{ ...bell, party: ['Mira', 'Besk'] }],
      sessions: [withPart(session, session.parts[0]!.id, (part) => ({ ...part, text: 'Three rings.' })), about],
      encounters: [{ ...mill, notes: 'Flour. A trapdoor.' }],
      monsters: [{ ...warden, ac: 18 }, eel],
    };
    expect(changed(saved(), now)).toEqual({
      campaign: true,
      about: false,
      sessions: ['Session 1'],
      encounters: ['The mill'],
      monsters: [{ id: warden.id, name: 'Bell Warden' }],
    });
    expect(changed(saved(), { ...here, sessions: [session, { ...about, parts: [] }] })).toMatchObject({ about: true });
  });

  it('counts a monster’s picture as the monster, also one of the free rules', () => {
    const now = { ...here, pictures: { [eel.id]: 'icon:fish', 'srd:wolf': 'icon:dog' } };
    const file = { ...saved(), pictures: { [eel.id]: 'icon:bell', 'srd:wolf': 'icon:bell', 'srd:ape': 'icon:bell' } };
    const { monsters } = changed(file, now);
    expect(monsters.map(({ id }) => id)).toEqual([eel.id, 'srd:wolf']);
  });

  it('doesn’t mistake notes longer than a file keeps for the same ones cut short', () => {
    const long = { ...here, encounters: [{ ...mill, notes: 'x'.repeat(100_001) }] };
    expect(changed(saved(long), long).encounters).toEqual(['The mill']);
  });

  it('leaves out the monsters the game master keeps, and brings in the new ones', () => {
    const file = { ...saved(), pictures: { [warden.id]: 'icon:bell', [eel.id]: 'icon:fish' } };
    const kept = withoutMonsters(file, [warden.id]);
    expect(kept.monsters).toEqual([eel]);
    expect(kept.pictures).toEqual({ [eel.id]: 'icon:fish' });
  });

  it('of a file without a campaign is the encounters that are here, wherever they are now', () => {
    const mail = newCampaign('The Night Mail', LATER);
    const file: LoadedFile = { ...saved(), campaign: null, party: ['Fenn'] };
    const now = { ...here, open: mail, campaigns: [bell, mail] };
    expect(isEmpty(changed(file, now))).toBe(true);
    expect(changed(file, { ...now, encounters: [{ ...mill, notes: 'New.' }] })).toMatchObject({
      campaign: false,
      encounters: ['The mill'],
    });
  });
});

describe('whether more is here than the file just loaded holds', () => {
  const more = (now: Partial<Here>, file = saved()) => holdsMore(file, bell.id, { ...here, ...now });
  const mail = newCampaign('The Night Mail', LATER);

  it('is no when all of it came from the file, whatever other campaigns have', () => {
    expect(more({})).toBe(false);
    expect(more({ encounters: [mill, newEncounter('enc:coach', 'The coach', NOW, mail)] })).toBe(false);
  });

  it('is yes for whatever stayed beside it', () => {
    expect(more({ encounters: [mill, newEncounter('enc:ferry', 'The ferry', NOW, bell)] })).toBe(true);
    expect(more({ sessions: [session, about, newSession('Session 2', 'Notes', LATER, bell.id)] })).toBe(true);
    expect(more({ pictures: { ...here.pictures, 'srd:wolf': 'icon:dog' } })).toBe(true);
    expect(more({}, withoutMonsters(saved(), [warden.id]))).toBe(true);
  });

  it('is yes for what was changed while the file was being stored', () => {
    expect(more({ campaigns: [{ ...bell, name: 'The Bell' }] })).toBe(true);
    expect(more({ encounters: [{ ...mill, notes: 'A trapdoor.' }] })).toBe(true);
    expect(more({ monsters: [{ ...warden, ac: 19 }] })).toBe(true);
    // When an encounter was last changed says nothing.
    expect(more({ encounters: [{ ...mill, changed: LATER.toISOString() }] })).toBe(false);
  });

  it('is yes when not all of the file could be read', () => {
    expect(more({}, { ...saved(), skipped: 1 })).toBe(true);
    expect(more({}, { ...saved(), cut: true })).toBe(true);
  });
});
