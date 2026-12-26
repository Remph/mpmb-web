// Text boxes that save by themselves while the player types: notes, the profile, a game master's encounter. A browser
// only says `change` when a box loses the focus, so ten minutes of notes were gone when the page reloaded, the browser's
// Back was used or the iPad threw the page away. Saving on every key would run MPMB's scripts on every key.
//
// And boxes that apply only when the player leaves them (leftBox): a number half typed is another number. The browser's
// Back, a reload or a deleted row is leaving them too, so those call `typing.flush` before anything else happens.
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

  /** What applies only once the player leaves it (leftBox), and has something typed. */
  private readonly leaving = new Map<object, () => void>();

  /** `apply` applies what `key` stands for, once: a box, or changes that wait a moment to go out together. */
  addLeaving(key: object, apply: () => void): void {
    this.leaving.set(key, apply);
  }

  isLeaving(key: object): boolean {
    return this.leaving.has(key);
  }

  /** `key` has applied by itself. */
  dropLeaving(key: object): void {
    this.leaving.delete(key);
  }

  /** Whether any box holds something typed that isn't saved or applied yet. */
  get waits(): boolean {
    return this.waiting.size > 0 || this.leaving.size > 0;
  }

  /** The player gives up what is typed in the boxes that apply when left: their window closes with Escape. */
  forget(): void {
    this.leaving.clear();
  }

  /** Saves the boxes that save by themselves: the page goes out of sight, and the player may come back and type on. */
  save(): void {
    [...this.waiting.values()].forEach((save) => save());
  }

  /** The player leaves every box now: another place opens, or what a box belongs to goes away or moves. */
  flush(): void {
    this.save();
    // Applying a box can add changes that wait to go out together (the ability scores): forEach comes to them too.
    this.leaving.forEach((apply, key) => {
      this.leaving.delete(key);
      apply();
    });
  }
}

export const typing = new Typing();

/**
 * Wires a text box up: `stored` is the text as saved, `save` writes a typed one (and decides whether it is a change).
 * Returns `show`, for when the stored text changed, and `remove`, for when the box goes away.
 *
 * While the player is in the box, what comes back from a save doesn't touch it: a stored text that differs (trimmed,
 * say) would swallow the space before the next word and move the caret to the end.
 *
 * `shared`: the text can also change in another tab while the player is in the box, and a save here shows in `stored`
 * at once. With nothing left to save, such a newer text comes into the box: the old one would go on showing over it, and
 * be saved over it on leaving the box. Not for MPMB's fields: the engine's answer to the player's own text (a height in
 * other units) would look like one.
 */
export function typedBox(box: Box, stored: () => string, save: (text: string) => void, shared = false) {
  /** From the first key until the player leaves the box. */
  let typed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** What the last save here made of a `shared` text; undefined before one. */
  let own: string | undefined;
  let removed = false;

  const show = (): void => {
    const text = stored();
    if (own !== undefined && text !== own && !typing.has(box)) typed = false;
    // Writing the same text again would still move the caret.
    if (!typed && box.value !== text) box.value = text;
  };
  const saveNow = (): void => {
    clearTimeout(timer);
    typing.drop(box);
    save(box.value);
    // Not once the box is gone: what it belonged to may be gone too.
    if (shared && !removed) own = stored();
  };
  const onInput = (): void => {
    typed = true;
    clearTimeout(timer);
    timer = setTimeout(saveNow, TYPED_SAVE_MS);
    typing.add(box, saveNow);
  };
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
 * last key, when the player leaves the box, and when the box goes away. `shared`: typedBox above.
 */
export function savesTyped(stored: () => string, save: (text: string) => void, shared = false): Attachment<Box> {
  return (box) => {
    const { show, remove } = typedBox(box, stored, save, shared);
    $effect(show);
    return remove;
  };
}

type Apply = (text: string) => boolean | Promise<void>;

/**
 * Wires up a text box that applies when the player leaves it: `stored` is MPMB's text, `apply` takes a typed one and
 * says whether it can be used; if not, the box shows MPMB's again. It can also give a promise, for a text that may turn
 * out to change nothing ("9" for "+9"): once that is through, the box shows MPMB's. Returns `show`, for when MPMB's text
 * changed, and `remove`, for when the box goes away: with a typed text still in it, that is leaving it too.
 *
 * MPMB's answer to one change may come while the player already types the next. A plain `value` would put the answer
 * over what is typed; when the box then shows the same as when the player came, the browser says no `change` either,
 * and the typed text is gone without a word.
 */
export function leftBox(box: Box, stored: () => string, apply: Apply) {
  // From the first key until the player leaves the box, `typing` holds it.
  /** MPMB's text when the box last looked at it: only a new one replaces a typed text that waits for its answer. */
  let last: string | undefined;

  const show = (): void => {
    const text = stored();
    if (typing.isLeaving(box) || text === last) return;
    last = text;
    // Writing the same text again would still move the caret.
    if (box.value !== text) box.value = text;
  };
  /** Counts the texts applied: only the last one's answer says what the box shows. */
  let applied = 0;
  const settle = (mine: number): void => {
    if (mine !== applied || typing.isLeaving(box)) return;
    last = stored();
    if (box.value !== last) box.value = last;
  };
  const leave = (): void => {
    typing.dropLeaving(box);
    last = stored();
    const mine = ++applied;
    const done = apply(box.value);
    if (!done) box.value = stored();
    else if (done !== true) void done.then(() => settle(mine));
  };
  const onInput = (): void => typing.addLeaving(box, leave);
  // Only what is typed since the box last applied: after `typing.flush` the browser still says `change`, and a number
  // applied twice counts twice for a box that adds up (an attack's to hit).
  const changed = (): void => {
    if (typing.isLeaving(box)) leave();
  };
  // Typed back to the text the player came to: the browser says no `change`, but MPMB's may be another by now. The
  // window losing the focus says `blur` too, but then the player is still in the box.
  const blurred = (): void => {
    if (box.ownerDocument?.activeElement !== box) changed();
  };
  const onChange = (): void => queueMicrotask(changed);
  const onBlur = (): void => queueMicrotask(blurred);

  box.addEventListener('input', onInput);
  box.addEventListener('change', onChange);
  box.addEventListener('blur', onBlur);
  const remove = (): void => {
    box.removeEventListener('input', onInput);
    box.removeEventListener('change', onChange);
    box.removeEventListener('blur', onBlur);
    if (!typing.isLeaving(box)) return;
    typing.dropLeaving(box);
    apply(box.value);
  };
  return { show, remove };
}

/** For a text box, in place of its `value` and `onchange`: leftBox above. */
export function appliesOnLeaving(stored: () => string, apply: Apply): Attachment<Box> {
  return (box) => {
    const { show, remove } = leftBox(box, stored, apply);
    $effect(show);
    return remove;
  };
}
