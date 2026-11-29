/**
 * M6 (motion, 2026-11-29): the lit tab's underline slides from the old tab to the new one, so the eye follows which way
 * the player moved. A Svelte action on a tab row (`role="tablist"`): it adds one line under the row's lit tab
 * (aria-selected) and moves it when another tab lights up or the row changes size. The tabs' own underline
 * (`::after`) stays for a device set to reduce motion, which gets no line from here; the row's `inked` class hides it
 * otherwise. The row must be `position: relative`.
 */
import { motionOn } from '../motion.ts';

export function tabInk(row: HTMLElement): { destroy(): void } | void {
  if (!motionOn()) return;
  const ink = document.createElement('span');
  ink.setAttribute('aria-hidden', 'true');
  Object.assign(ink.style, {
    position: 'absolute',
    bottom: '0',
    height: '3px',
    borderRadius: '2px',
    background: 'var(--accent)',
    pointerEvents: 'none',
  });
  // At the end: the rows' tabs come from an {#each}, which keeps its own place at the start.
  row.append(ink);
  row.classList.add('inked');

  let placed = false;
  const place = () => {
    const lit = row.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    ink.hidden = !lit;
    if (!lit) return;
    // The same 0.5 rem inset as the tabs' own underline.
    const inset = parseFloat(getComputedStyle(row).fontSize) * 0.5;
    ink.style.left = `${lit.offsetLeft + inset}px`;
    ink.style.width = `${Math.max(0, lit.offsetWidth - 2 * inset)}px`;
    if (!placed) {
      placed = true;
      // The first place is where the line starts, not a slide from the row's left end.
      requestAnimationFrame(() => {
        ink.style.transition = 'left 260ms cubic-bezier(0.2, 0.8, 0.2, 1), width 260ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      });
    }
  };
  place();
  const lit = new MutationObserver(place);
  lit.observe(row, { subtree: true, attributes: true, attributeFilter: ['aria-selected'], childList: true });
  const size = new ResizeObserver(place);
  size.observe(row);
  return {
    destroy() {
      lit.disconnect();
      size.disconnect();
      ink.remove();
    },
  };
}
