/* eslint-disable ts-patterns/no-magic-numbers -- times are the test data */
// Text boxes that save by themselves (typed.svelte.ts), on a stand-in box: Vitest has no page here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TYPED_SAVE_MS, typedBox, typing } from './typed.svelte.ts';

/** What typedBox uses of an <input> or <textarea>. */
class Box extends EventTarget {
  value = '';
  disabled = false;
  /** Whether the page's focus is in the box. */
  focused = true;

  get ownerDocument(): { activeElement: Box | null } {
    return { activeElement: this.focused ? this : null };
  }

  /** The player types: the text so far, and the browser's event. */
  type(text: string): void {
    this.value = text;
    this.dispatchEvent(new Event('input'));
  }

  /** The player leaves the box: the browser says `change` when its text did. */
  leave(changed = true): void {
    this.focused = false;
    if (changed) this.dispatchEvent(new Event('change'));
    this.dispatchEvent(new Event('blur'));
  }
}

/** A box on a stored text that `save` writes, trimmed as MPMB might. */
function boxOn(text: string) {
  let stored = text;
  const saves: string[] = [];
  const box = new Box();
  const save = vi.fn((typed: string) => {
    saves.push(typed);
    stored = typed.trim();
  });
  const { show, remove } = typedBox(box as unknown as HTMLTextAreaElement, () => stored, save);
  show();
  return {
    box,
    saves,
    remove,
    show,
    /** MPMB (or another device) changes the text. */
    store: (next: string) => {
      stored = next;
      show();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  typing.flush();
  vi.useRealTimers();
});

describe('a text box that saves by itself', () => {
  it('shows the stored text, also after it changed elsewhere', () => {
    const { box, store } = boxOn('Camp');
    expect(box.value).toBe('Camp');
    store('Camp at the river');
    expect(box.value).toBe('Camp at the river');
  });

  it('saves a moment after the last key, not on every key', () => {
    const { box, saves } = boxOn('');
    box.type('Ca');
    vi.advanceTimersByTime(TYPED_SAVE_MS - 1);
    box.type('Camp');
    vi.advanceTimersByTime(TYPED_SAVE_MS - 1);
    expect(saves).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(saves).toEqual(['Camp']);
  });

  it('says that something is not saved from the first key until the save', () => {
    const { box } = boxOn('');
    expect(typing.unsaved).toBe(false);
    box.type('C');
    expect(typing.unsaved).toBe(true);
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    expect(typing.unsaved).toBe(false);
  });

  it('leaves the box alone while the player is in it, though the saved text came back changed', () => {
    const { box, saves, show } = boxOn('');
    box.type('Camp ');
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    show();
    // Stored without the space at the end: the next word still needs it.
    expect(box.value).toBe('Camp ');
    box.type('Camp at');
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    expect(saves).toEqual(['Camp ', 'Camp at']);
  });

  it('saves at once when the player leaves it, and then shows what was stored', () => {
    const { box, saves } = boxOn('');
    box.type('Camp ');
    box.leave();
    expect(saves).toEqual(['Camp ']);
    expect(box.value).toBe('Camp');
    vi.advanceTimersByTime(TYPED_SAVE_MS * 2);
    expect(saves).toEqual(['Camp ']);
  });

  it('typed and taken back: once left, it shows what is stored later instead of writing the old text over it', () => {
    const { box, saves, store } = boxOn('Camp');
    box.type('Camps');
    box.type('Camp');
    // As it was when the player came to it: no `change`.
    box.leave(false);
    expect(typing.unsaved).toBe(false);
    store('Camp at the river');
    expect(box.value).toBe('Camp at the river');
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    expect(saves).toEqual(['Camp']);
  });

  it('goes on as before when only the window loses the focus', () => {
    const { box, saves, show } = boxOn('');
    box.type('Camp ');
    box.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    show();
    expect(box.value).toBe('Camp ');
    expect(saves).toEqual(['Camp ']);
  });

  it('keeps showing what was typed when the box was switched off meanwhile', () => {
    const { box } = boxOn('');
    box.type('Camp ');
    box.disabled = true;
    box.leave();
    expect(box.value).toBe('Camp ');
  });

  it('saves every waiting box when the page goes out of sight or another place opens', () => {
    const one = boxOn('');
    const two = boxOn('');
    one.box.type('Camp');
    two.box.type('Watch');
    typing.flush();
    expect(one.saves).toEqual(['Camp']);
    expect(two.saves).toEqual(['Watch']);
    expect(typing.unsaved).toBe(false);
  });

  it('saves when it goes away with text in it (a phone turned sideways lays the page out anew)', () => {
    const { box, saves, remove } = boxOn('');
    box.type('Camp');
    remove();
    expect(saves).toEqual(['Camp']);
    expect(typing.unsaved).toBe(false);
  });

  it('gone without a key typed saves nothing', () => {
    const { saves, remove } = boxOn('Camp');
    remove();
    expect(saves).toEqual([]);
  });
});
