/* eslint-disable ts-patterns/no-magic-numbers -- times are the test data */
// Text boxes that save by themselves (typed.svelte.ts), on a stand-in box: Vitest has no page here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leftBox, TYPED_SAVE_MS, typedBox, typing } from './typed.svelte.ts';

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

  /** The player leaves the box: the browser says `change` when its text did. The box acts a microtask later. */
  async leave(changed = true): Promise<void> {
    this.unfocus(changed);
    await Promise.resolve();
  }

  /** The same events, and nothing has acted on them yet: Chrome says them while a box is taken off the page. */
  unfocus(changed = true): void {
    this.focused = false;
    if (changed) this.dispatchEvent(new Event('change'));
    this.dispatchEvent(new Event('blur'));
  }
}

/** A box on a stored text that `save` writes, trimmed as MPMB might. */
function boxOn(text: string, shared = false) {
  let stored = text;
  const saves: string[] = [];
  const box = new Box();
  const save = vi.fn((typed: string) => {
    saves.push(typed);
    stored = typed.trim();
  });
  const { show, remove } = typedBox(box as unknown as HTMLTextAreaElement, () => stored, save, shared);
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

  it('saves at once when the player leaves it, and then shows what was stored', async () => {
    const { box, saves } = boxOn('');
    box.type('Camp ');
    await box.leave();
    expect(saves).toEqual(['Camp ']);
    expect(box.value).toBe('Camp');
    vi.advanceTimersByTime(TYPED_SAVE_MS * 2);
    expect(saves).toEqual(['Camp ']);
  });

  it('typed and taken back: once left, it shows what is stored later instead of writing the old text over it', async () => {
    const { box, saves, store } = boxOn('Camp');
    box.type('Camps');
    box.type('Camp');
    // As it was when the player came to it: no `change`.
    await box.leave(false);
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

  it('takes over a text another tab stored, with the cursor still in the box and nothing left to save', async () => {
    const { box, saves, show, store } = boxOn('', true);
    box.type('Camp ');
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    // Its own text, stored without the space, is no news.
    show();
    expect(box.value).toBe('Camp ');
    store('Camp at the river');
    expect(box.value).toBe('Camp at the river');
    await box.leave(false);
    expect(saves).toEqual(['Camp ']);
  });

  it('keeps what is typed and not saved yet when another tab stores a text', () => {
    const { box, saves, store } = boxOn('', true);
    box.type('Camp');
    store('A river');
    expect(box.value).toBe('Camp');
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    expect(saves).toEqual(['Camp']);
  });

  it('leaves the box alone when MPMB makes another text of the one typed', () => {
    const { box, store } = boxOn('');
    box.type('6 feet');
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    store("6'0");
    expect(box.value).toBe('6 feet');
  });

  it('keeps showing what was typed when the box was switched off meanwhile', async () => {
    const { box } = boxOn('');
    box.type('Camp ');
    box.disabled = true;
    await box.leave();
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

  it('taken off the page in Chrome: saves nothing while the page changes, and once when it is gone', async () => {
    const { box, saves, remove } = boxOn('');
    box.type('Camp');
    box.unfocus();
    expect(saves).toEqual([]);
    remove();
    await Promise.resolve();
    vi.advanceTimersByTime(TYPED_SAVE_MS);
    expect(saves).toEqual(['Camp']);
  });

  it('gone without a key typed saves nothing', () => {
    const { saves, remove } = boxOn('Camp');
    remove();
    expect(saves).toEqual([]);
  });
});

describe('a text box that applies when the player leaves it', () => {
  /** A box on MPMB's number; `apply` says whether a typed text can be used ("lots" can't). */
  function numberBox(text: string) {
    let stored = text;
    const applied: string[] = [];
    const box = new Box();
    const { show, remove } = leftBox(
      box as unknown as HTMLInputElement,
      () => stored,
      (typed) => {
        applied.push(typed);
        return typed !== 'lots';
      },
    );
    show();
    return {
      box,
      applied,
      remove,
      /** MPMB's answer: `next` is its number now, maybe the same as before. */
      answer: (next: string) => {
        stored = next;
        show();
      },
    };
  }

  it("shows MPMB's number, also after it changed", () => {
    const { box, answer } = numberBox('+8');
    expect(box.value).toBe('+8');
    answer('+9');
    expect(box.value).toBe('+9');
  });

  it('applies nothing before the player leaves the box', async () => {
    const { box, applied } = numberBox('+8');
    box.type('+9');
    vi.advanceTimersByTime(TYPED_SAVE_MS * 2);
    expect(applied).toEqual([]);
    await box.leave();
    expect(applied).toEqual(['+9']);
  });

  it('keeps what is being typed when the answer to an earlier change comes in', async () => {
    const { box, applied, answer } = numberBox('+8');
    box.type('+1');
    answer('+9');
    expect(box.value).toBe('+1');
    box.type('+10');
    await box.leave();
    expect(applied).toEqual(['+10']);
  });

  it("shows MPMB's number of now again for a text it can't use", async () => {
    const { box, answer } = numberBox('+8');
    box.type('lots');
    answer('+9');
    await box.leave();
    expect(box.value).toBe('+9');
  });

  it('keeps a text it can use until the answer to it comes in', async () => {
    const { box, answer } = numberBox('+8');
    box.type('+10');
    await box.leave();
    // The answer to a change before this one: MPMB's number is still the old one.
    answer('+8');
    expect(box.value).toBe('+10');
    answer('+10');
    expect(box.value).toBe('+10');
    answer('+11');
    expect(box.value).toBe('+11');
  });

  it('applies a text that is the same as when the player came, though the number changed meanwhile', async () => {
    const { box, applied, answer } = numberBox('+8');
    box.type('+7');
    answer('+9');
    box.type('+8');
    // As it was when the player came to it: no `change`.
    await box.leave(false);
    expect(applied).toEqual(['+8']);
  });

  it('applies a typed text when it goes away, once, also after the events Chrome says then', async () => {
    const firefox = numberBox('+8');
    firefox.box.type('+9');
    firefox.remove();
    expect(firefox.applied).toEqual(['+9']);

    const chrome = numberBox('+8');
    chrome.box.type('+9');
    chrome.box.unfocus();
    expect(chrome.applied).toEqual([]);
    chrome.remove();
    await Promise.resolve();
    expect(chrome.applied).toEqual(['+9']);
  });

  it('another place opens (Back) with the cursor still in it: applies then, and not again when it goes', async () => {
    const { box, applied, remove } = numberBox('+8');
    box.type('+9');
    typing.flush();
    expect(applied).toEqual(['+9']);
    box.unfocus();
    remove();
    await Promise.resolve();
    typing.flush();
    expect(applied).toEqual(['+9']);
  });

  it('applies nothing when only the page goes out of sight: the player may come back and type on', async () => {
    const { box, applied } = numberBox('+8');
    box.type('+1');
    typing.save();
    expect(applied).toEqual([]);
    box.type('+10');
    await box.leave();
    expect(applied).toEqual(['+10']);
  });

  it("says nothing about unsaved text: it isn't meant to be saved yet", () => {
    const { box } = numberBox('+8');
    box.type('+9');
    expect(typing.unsaved).toBe(false);
  });

  it('given up (Escape), it applies nothing, also after the events Chrome says when it goes', async () => {
    const { box, applied, remove } = numberBox('+8');
    box.type('+9');
    typing.forget();
    box.unfocus();
    remove();
    await Promise.resolve();
    expect(applied).toEqual([]);
  });

  it('changes that a box adds while the player leaves go out too, once', () => {
    const sent: string[] = [];
    const batch = {};
    const box = new Box();
    leftBox(
      box as unknown as HTMLInputElement,
      () => '8',
      (typed) => {
        typing.addLeaving(batch, () => sent.push(typed));
        return true;
      },
    );
    box.type('15');
    typing.flush();
    typing.flush();
    expect(sent).toEqual(['15']);
  });

  it('a change still under way: the box shows the outcome of the last one once it is through', async () => {
    const box = new Box();
    let stored = '+8';
    const through: (() => void)[] = [];
    const { show } = leftBox(
      box as unknown as HTMLInputElement,
      () => stored,
      () => new Promise<void>((resolve) => through.push(resolve)),
    );
    show();
    box.type('9');
    await box.leave();
    box.type('+10');
    await box.leave();
    stored = '+9';
    // The first one's answer: the +10 still waits for its own.
    through[0]?.();
    await Promise.resolve();
    expect(box.value).toBe('+10');
    box.type('lots');
    through[1]?.();
    await Promise.resolve();
    // The player is back in the box.
    expect(box.value).toBe('lots');
    await box.leave();
    through[2]?.();
    await Promise.resolve();
    expect(box.value).toBe('+9');
  });

  it('gone after the player left it, it applies nothing more', async () => {
    const { box, applied, remove } = numberBox('+8');
    box.type('+9');
    await box.leave();
    remove();
    expect(applied).toEqual(['+9']);
  });

  it('left without a key typed, it applies nothing', async () => {
    const { box, applied } = numberBox('+8');
    await box.leave(false);
    expect(applied).toEqual([]);
  });
});
