/**
 * The press animation shrinks a pressed button to 96 % (app.css). A press that starts close to the button's edge can
 * then end just outside it: the browser sends the click to whatever holds the button, and the tap does nothing (up to
 * 5 px on each side of a 240 px button; on a phone's full-width button it is more). This hands such
 * a click to the button the press began on, when it ended inside the button's size before the shrink. A press dragged
 * further off still cancels, as browsers do.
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

export function keepEdgePresses(root: Document = document): void {
  let pressed: HTMLButtonElement | null = null;
  /** The windows that were open when the press began. */
  let windows: Element[] = [];
  const openWindows = (): Element[] => [...root.querySelectorAll('dialog[open]')];
  root.addEventListener(
    'pointerdown',
    (event) => {
      pressed = event.target instanceof Element ? event.target.closest('button') : null;
      windows = openWindows();
    },
    true,
  );
  root.addEventListener('pointercancel', () => (pressed = null), true);
  root.addEventListener(
    'click',
    (event) => {
      const from = pressed;
      pressed = null;
      const target = event.target;
      // Only a pointer's click (a key's has detail 0) that went to something around the button, not into it.
      if (!from || event.detail === 0 || !(target instanceof Node) || from.contains(target) || !target.contains(from))
        return;
      if (from.disabled || !from.isConnected) return;
      if (openWindows().some((open) => !windows.includes(open))) return;
      const rect = from.getBoundingClientRect();
      const box = {
        x: rect.left + rect.width * HALF,
        y: rect.top + rect.height * HALF,
        // offsetWidth and offsetHeight ignore transforms: the size before the shrink.
        width: from.offsetWidth,
        height: from.offsetHeight,
      };
      if (!insideUnshrunk(box, event.clientX, event.clientY)) return;
      // The stray click must not reach what holds the button (a window's own click handling, a row's).
      event.preventDefault();
      event.stopPropagation();
      from.click();
    },
    true,
  );
}
