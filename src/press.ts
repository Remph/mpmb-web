/**
 * The press animation shrinks a pressed button to 96 % (app.css). A press that starts close to the button's edge can
 * then end just outside it: the browser sends the click to whatever holds the button, and the tap does nothing (up to
 * 5 px on each side of a 240 px button; on a phone's full-width button it is more). This hands such
 * a click to the button the press began on, when it ended inside the button's size before the shrink. A press dragged
 * further off still cancels, as browsers do.
 *
 * The button can also move away under the finger: a window grows when an item's text arrives, and its buttons go down
 * with its edge. The finger then lifts where the button was when the press began, and that counts too. A mouse's click
 * goes to what holds the button then, a finger's to whatever lies there now, which must not get it: that could be a
 * drop-down, which opens on the `mousedown` a browser sends after the finger has lifted.
 *
 * The browser sends such a click too when a window opens in the middle of a press (MPMB's pop-ups open by themselves):
 * the button is behind the window then, and the press doesn't count. Handed on, it once opened a second window on top
 * of the pop-up, which hid it while MPMB waited for its answer.
 */

/** A button's place on screen: its middle (a scale keeps it) and its size before any transform. */
export interface Unshrunk {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Px allowed for rounding at the button's edge. */
const ROUNDING = 0.5;
const HALF = 0.5;

/** Whether a point lies inside the button as it is without the press's shrink. */
export function insideUnshrunk(box: Unshrunk, x: number, y: number): boolean {
  return Math.abs(x - box.x) <= box.width * HALF + ROUNDING && Math.abs(y - box.y) <= box.height * HALF + ROUNDING;
}

/** The button's place now. offsetWidth and offsetHeight ignore transforms: the size before the shrink. */
function unshrunk(button: HTMLButtonElement): Unshrunk {
  const rect = button.getBoundingClientRect();
  return {
    x: rect.left + rect.width * HALF,
    y: rect.top + rect.height * HALF,
    width: button.offsetWidth,
    height: button.offsetHeight,
  };
}

export function keepEdgePresses(root: Document = document): void {
  let pressed: { button: HTMLButtonElement; at: Unshrunk } | null = null;
  /** The windows that were open when the press began. */
  let windows: Element[] = [];
  const openWindows = (): Element[] => [...root.querySelectorAll('dialog[open]')];
  root.addEventListener(
    'pointerdown',
    (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      pressed = button && { button, at: unshrunk(button) };
      windows = openWindows();
    },
    true,
  );
  root.addEventListener('pointercancel', () => (pressed = null), true);
  /** The pressed button, when this event went past it though the press ended on it, or where it was. */
  const missed = (event: MouseEvent): HTMLButtonElement | null => {
    const target = event.target;
    if (!pressed || !(target instanceof Node)) return null;
    const { button, at } = pressed;
    if (button.contains(target) || button.disabled || !button.isConnected) return null;
    // Taken off the screen meanwhile (display: none has no size): it can't be meant any more.
    if (button.offsetWidth === 0) return null;
    if (openWindows().some((open) => !windows.includes(open))) return null;
    const onIt = insideUnshrunk(unshrunk(button), event.clientX, event.clientY);
    // Something that lies over a button which is still there got the click rightly.
    if (onIt) return target.contains(button) ? button : null;
    return insideUnshrunk(at, event.clientX, event.clientY) ? button : null;
  };
  root.addEventListener(
    'mousedown',
    (event) => {
      if (missed(event)) event.preventDefault();
    },
    true,
  );
  root.addEventListener(
    'click',
    (event) => {
      // Only a pointer's click: a key's has detail 0.
      const button = event.detail === 0 ? null : missed(event);
      pressed = null;
      if (!button) return;
      // The stray click must not reach what holds the button (a window's own click handling, a row's).
      event.preventDefault();
      event.stopPropagation();
      button.click();
    },
    true,
  );
}
