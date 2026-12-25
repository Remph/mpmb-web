/**
 * Keeps what is typed in view while a touch keyboard is up. The keyboard lies over the page and the page isn't told:
 * its height and `svh` stay the same, only the browser's visual viewport shrinks to the part that can still be seen.
 *
 * - Windows (Modal.svelte) stay inside that part: `--seen-top` and `--seen-height` on <html> say where it is, for as
 *   long as the keyboard is up.
 * - On the page the browser scrolls to the box by itself, but that can't bring up a box inside a sticky column, which
 *   stands still while the page scrolls: the last initiative numbers of a fight stayed behind an iPad's keyboard.
 */

/** A stretch of the screen, in px from the top of the layout viewport, as getBoundingClientRect counts. */
export interface Stretch {
  top: number;
  bottom: number;
}

/** Px between the box and the keyboard. */
const GAP = 16;
/** Less than this gone is a browser's bar, or the row of keys an iPad shows beside a real keyboard. */
const LEAST_KEYBOARD = 100;
/** With less than this to be seen (a phone held sideways) a window has no room between title and buttons for its box. */
const LEAST_HEIGHT = 240;
/** Zoomed in further than this, the visual viewport is small because of the zoom, not because of a keyboard. */
const ZOOMED = 1.01;

/** The `type`s of an <input> that bring up no keyboard. */
const NOT_TYPED = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/** Whether the cursor in this element means that someone types. */
export function takesText(element: Element | null): boolean {
  if (!element) return false;
  if (element.tagName === 'INPUT') return !NOT_TYPED.has((element as HTMLInputElement).type);
  return element.tagName === 'TEXTAREA';
}

/**
 * How far a box must go up to be seen whole; one higher than the room only until its top is at the room's top. In whole
 * px, as browsers scroll: a rest of half a px would never go away and look like a page that can't scroll any further.
 */
export function wayUp(box: Stretch, seen: Stretch): number {
  return Math.ceil(Math.max(0, Math.min(box.bottom + GAP - seen.bottom, box.top - GAP - seen.top)));
}

/** The nearest sticky box around an element. */
function stickyAround(element: Element): HTMLElement | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (getComputedStyle(at).position === 'sticky') return at;
  }
  return null;
}

export function keepTypingInView(): void {
  const view = window.visualViewport;
  if (!view) return;
  const html = document.documentElement;
  /** What was changed on the page for the box being typed in: its sticky column, and room under the page's end. */
  let moved: { box: Element; column: HTMLElement | null } | null = null;

  /** What can be seen without a keyboard, at this width (another one is a turned screen). */
  let open = { width: view.width, height: view.height };
  const touch = matchMedia('(pointer: coarse)');

  /** The box being typed in while a keyboard is up; null without one, so nothing here moves on a laptop. */
  const typedIn = (): Element | null => {
    if (view.scale > ZOOMED) return null;
    const active = document.activeElement;
    if (!takesText(active)) {
      open = { width: view.width, height: view.height };
      return null;
    }
    // The page's own height as well: the screen can turn while someone types. On a laptop only that one: its browser
    // window can be made lower with the cursor in a box, which is no keyboard.
    const full = Math.max(html.clientHeight, touch.matches && open.width === view.width ? open.height : 0);
    return full - view.height >= LEAST_KEYBOARD ? active : null;
  };

  const putBack = () => {
    if (!moved) return;
    moved.column?.style.removeProperty('top');
    document.body.style.removeProperty('padding-bottom');
    moved = null;
  };

  /** Tells the windows what can be seen, or nothing without a keyboard. */
  const place = () => {
    const box = typedIn();
    if (moved && moved.box !== box) putBack();
    if (box && view.height >= LEAST_HEIGHT) {
      html.style.setProperty('--seen-top', `${Math.max(0, view.offsetTop)}px`);
      html.style.setProperty('--seen-height', `${view.height}px`);
    } else {
      html.style.removeProperty('--seen-top');
      html.style.removeProperty('--seen-height');
    }
  };

  const bringUp = () => {
    place();
    const box = typedIn();
    if (!box) return;
    // A window that just got smaller scrolls inside; the page behind it stays.
    if (box.closest('dialog')) return box.scrollIntoView({ block: 'nearest' });
    // Measured from where everything usually stands: the keyboard may have another height now.
    putBack();
    const left = () =>
      wayUp(box.getBoundingClientRect(), { top: view.offsetTop, bottom: view.offsetTop + view.height });
    if (left() === 0) return;
    const column = stickyAround(box);
    moved = { box, column };
    const top = column ? Number.parseFloat(getComputedStyle(column).top) : NaN;
    if (!Number.isNaN(top)) column?.style.setProperty('top', `${top - left()}px`);
    // The rest, when the column wasn't stuck yet or there is none.
    window.scrollBy(0, left());
    if (left() === 0) return;
    // The page ends here: room to scroll on.
    document.body.style.setProperty('padding-bottom', `${html.clientHeight}px`);
    window.scrollBy(0, left());
  };

  // A frame later: the box a tap brings onto the page has its place then, and the focus has arrived.
  const soon = () => requestAnimationFrame(bringUp);
  document.addEventListener('focusin', soon);
  document.addEventListener('focusout', soon);
  view.addEventListener('resize', bringUp);
  // Only the windows go along: whoever scrolls away from the box means it.
  view.addEventListener('scroll', place);
}
