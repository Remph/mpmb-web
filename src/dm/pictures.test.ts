// Pictures of monsters, NPCs and items: what is taken from a file, what is drawn, and the monsters' own store.
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cropOf, drawnAs, iconPicture, MAX_PICTURE, pictureFrom } from './pictures.ts';

const PHOTO = 'data:image/webp;base64,UklGRg==';

describe('a picture from a file', () => {
  it('is one the app writes, or none', () => {
    expect(pictureFrom(PHOTO)).toBe(PHOTO);
    expect(pictureFrom('icon:wolf')).toBe('icon:wolf');
    for (const other of [
      'icon:nothing',
      'https://example.org/track.png',
      'data:image/svg+xml;base64,PHN2Zz4=',
      `${PHOTO}" onerror="x`,
      `data:image/png;base64,${'A'.repeat(MAX_PICTURE)}`,
      7,
      null,
    ])
      expect(pictureFrom(other)).toBeNull();
  });
});

describe('what is drawn', () => {
  it('is the own picture, the icon picked, or the usual icon', () => {
    expect(drawnAs(PHOTO, 'undead')).toEqual({ src: PHOTO });
    expect(drawnAs(iconPicture('bell'), 'undead')).toEqual({ icon: 'bell' });
    expect(drawnAs(null, 'undead')).toEqual({ icon: 'undead' });
    expect(drawnAs('icon:from-a-newer-build', 'undead')).toEqual({ icon: 'undead' });
  });

  it('is the middle of a wide picture and the upper part of a tall one', () => {
    expect(cropOf(300, 100)).toEqual({ x: 100, y: 0, size: 100 });
    expect(cropOf(100, 300)).toEqual({ x: 0, y: 30, size: 100 });
  });
});

describe("the monsters' pictures", () => {
  const reload = async () => {
    vi.resetModules();
    return (await import('./monster-pictures.svelte.ts')).monsterPictures;
  };
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('are kept over a reload, and taken away again', async () => {
    const pictures = await reload();
    expect(pictures.of('srd:wolf')).toBeNull();
    expect(await pictures.set({ 'srd:wolf': PHOTO, 'own:1': 'icon:bell' })).toBe(true);
    expect(pictures.of('srd:wolf')).toBe(PHOTO);

    const again = await reload();
    await again.load();
    expect(again.all).toEqual({ 'srd:wolf': PHOTO, 'own:1': 'icon:bell' });
    await again.set({ 'srd:wolf': null });
    expect(again.of('srd:wolf')).toBeNull();
    await again.load();
    expect(again.all).toEqual({ 'own:1': 'icon:bell' });
  });

  it('are none for a monster called like something every object has', async () => {
    const pictures = await reload();
    for (const id of ['constructor', 'toString', '__proto__']) expect(pictures.of(id)).toBeNull();
  });

  it('keep a change made while they are still being read', async () => {
    await (await reload()).set({ 'srd:wolf': PHOTO, 'srd:rat': PHOTO });
    const pictures = await reload();
    const reading = pictures.load();
    void pictures.set({ 'srd:wolf': null, 'srd:owl': 'icon:owl' });
    await reading;
    expect(pictures.all).toEqual({ 'srd:rat': PHOTO, 'srd:owl': 'icon:owl' });
  });

  it('show without a database, and say that they are not kept', async () => {
    const pictures = await reload();
    globalThis.indexedDB = {
      open: () => {
        throw new Error('no storage');
      },
    } as unknown as IDBFactory;
    await pictures.load();
    expect(await pictures.set({ 'srd:wolf': PHOTO })).toBe(false);
    expect(pictures.of('srd:wolf')).toBe(PHOTO);
  });
});
