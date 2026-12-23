// Text boxes that save by themselves while the player types: notes, the profile, a game master's encounter. A browser
// only says `change` when a box loses the focus, so ten minutes of notes were gone when the page reloaded, the browser's
// Back was used or the iPad threw the page away. Saving on every key would run MPMB's scripts on every key.
//
// And boxes that apply only when the player leaves them (leftBox): a number half typed is another number.
//
// A box with the focus can also be taken off the page (Back, another tab). Firefox and Safari say nothing then. Chrome
// says `change` and `blur`, in the middle of Svelte's update of the page, where no state may change: a save right there
// throws. So both kinds act on these events a microtask later: at once for a player who leaves the box, but after the
// update for a box taken away. By then its `remove` has taken care of the text, and the event does nothing more.
import type { Attachment } from 'svelte/attachments';

/** A typed text is saved this long after the last key. */
export const TYPED_SAVE_MS = 2_000;

type Box = HTMLInputElement | HTMLTextAreaElement;

/** What is typed and not saved yet, across all boxes on the page. */
class Typing {
  private readonly waiting = new Map<Box, () => void>();
  /** Whether a box holds text that isn't saved yet: the top bar mustn't say "Saved" then. */
  unsaved = $state(false);

  /** `save` saves the box now. */
  add(box: Box, save: () => void): void {
    this.waiting.set(box, save);
    this.unsaved = true;
  }

  drop(box: Box): void {
    this.waiting.delete(box);
    this.unsaved = this.waiting.size > 0;
  }

  has(box: Box): boolean {
    return this.waiting.has(box);
  }

  /** Saves every box now: the page goes out of sight, or another place opens. */
  flush(): void {
    [...this.waiting.values()].forEach((save) => save());
  }
}

export const typing = new Typing();

/**
 * Wires a text box up: `stored` is the text as saved, `save` writes a typed one (and decides whether it is a change).
 * Returns `show`, for when the stored text changed, and `remove`, for when the box goes away.
 *
 * While the player is in the box, what comes back from a save doesn't touch it: a stored text that differs (trimmed,
 * say) would swallow the space before the next word and move the caret to the end.
 */
export function typedBox(box: Box, stored: () => string, save: (text: string) => void) {
  /** From the first key until the player leaves the box. */
  let typed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = (): void => {
    const text = stored();
    // Writing the same text again would still move the caret.
    if (!typed && box.value !== text) box.value = text;
  };
  const saveNow = (): void => {
    clearTimeout(timer);
    typing.drop(box);
    save(box.value);
  };
  const onInput = (): void => {
    typed = true;
    clearTimeout(timer);
    timer = setTimeout(saveNow, TYPED_SAVE_MS);
    typing.add(box, saveNow);
  };
  let removed = false;
  const left = (): void => {
    if (removed) return;
    saveNow();
    typed = false;
    // Switched off meanwhile (another device took the character over): the save was dropped, and the text stays to be
    // copied.
    if (!box.disabled) show();
  };
  // Typed and taken back again, the text is as it was when the player came, and the browser says no `change`: without
  // this the box would go on showing it over whatever is stored later, and write it back with the next key. The window
  // losing the focus says `blur` too, but then the player is still in the box.
  const blurred = (): void => {
    if (typed && box.ownerDocument?.activeElement !== box) left();
  };
  const onChange = (): void => queueMicrotask(left);
  const onBlur = (): void => queueMicrotask(blurred);

  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  box.addEventListener('blur', onBlur);
  const remove = (): void => {
    removed = true;
    box.removeEventListener('input', onInput);
    box.removeEventListener('change', onChange);
    box.removeEventListener('blur', onBlur);
    if (typing.has(box)) saveNow();
  };
  return { show, remove };
}

/**
 * For a text box, in place of its `value` and `onchange`: shows `stored`, and gives `save` the text a moment after the
 * last key, when the player leaves the box, and when the box goes away.
 */
export function savesTyped(stored: () => string, save: (text: string) => void): Attachment<Box> {
  return (box) => {
    const { show, remove } = typedBox(box, stored, save);
    $effect(show);
    return remove;
  };
}

/**
 * Wires up a text box that applies when the player leaves it: `stored` is MPMB's text, `apply` takes a typed one and
 * says whether it can be used; if not, the box shows MPMB's again. Returns `show`, for when MPMB's text changed, and
 * `remove`, for when the box goes away: with a typed text still in it, that is leaving it too.
 *
 * MPMB's answer to one change may come while the player already types the next. A plain `value` would put the answer
 * over what is typed; when the box then shows the same as when the player came, the browser says no `change` either,
 * and the typed text is gone without a word.
 */
export function leftBox(box: HTMLInputElement, stored: () => string, apply: (text: string) => boolean) {
  /** From the first key until the player leaves the box. */
  let typed = false;
  /** MPMB's text when the box last looked at it: only a new one replaces a typed text that waits for its answer. */
  let last: string | undefined;

  const show = (): void => {
    const text = stored();
    if (typed || text === last) return;
    last = text;
    // Writing the same text again would still move the caret.
    if (box.value !== text) box.value = text;
  };
  const onInput = (): void => {
    typed = true;
  };
  let removed = false;
  const leave = (): void => {
    if (removed) return;
    typed = false;
    last = stored();
    if (!apply(box.value)) box.value = stored();
  };
  // Typed back to the text the player came to: the browser says no `change`, but MPMB's may be another by now. The
  // window losing the focus says `blur` too, but then the player is still in the box.
  const blurred = (): void => {
    if (typed && box.ownerDocument?.activeElement !== box) leave();
  };
  const onChange = (): void => queueMicrotask(leave);
  const onBlur = (): void => queueMicrotask(blurred);

  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  box.addEventListener('blur', onBlur);
  const remove = (): void => {
    removed = true;
    box.removeEventListener('input', onInput);
    box.removeEventListener('change', onChange);
    box.removeEventListener('blur', onBlur);
    if (typed) apply(box.value);
  };
  return { show, remove };
}

/** For a text box, in place of its `value` and `onchange`: leftBox above. */
export function appliesOnLeaving(stored: () => string, apply: (text: string) => boolean): Attachment<HTMLInputElement> {
  return (box) => {
    const { show, remove } = leftBox(box, stored, apply);
    $effect(show);
    return remove;
  };
}
