/**
 * Motion: the lit tab's underline slides from the old tab to the new one, so the eye follows which way
 * the player moved. A Svelte attachment on a row of tabs (TabRow's, and app.css's `.line-tabs`): it adds one line
 * under the row's lit tab (selected, pressed or current) and moves it when another tab lights up or the tabs change
 * size. In a row that wraps, a tab on another line gets it growing from its middle: sliding there, it would strike
 * through words. The tabs' own underline stays for a device set to reduce motion, which gets no line from here; the
 * row's `inked` class hides it otherwise. That class is added here, so the row's own classes must not change: Svelte
 * would write them all anew, without it. The row must be `position: relative`; its `--tab-lit` colours the line.
 */
import type { Attachment } from 'svelte/attachments';
import { motionOn } from '../motion.ts';

const LIT = ':scope > :is([aria-selected="true"], [aria-pressed="true"], [aria-current])';
const LINE_PX = 3;
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const SLIDE = `left 260ms ${EASING}, width 260ms ${EASING}`;
const GROW_MS = 240;

interface Ink {
  /** How far the line stays inside the tab on each side, in rem: as the tabs' own underline does. */
  inset?: number;
}

export function tabInk({ inset = 0 }: Ink = {}): Attachment<HTMLElement> {
  return (row) => {
    if (!motionOn()) return;
    const ink = document.createElement('span');
    ink.setAttribute('aria-hidden', 'true');
    Object.assign(ink.style, {
      position: 'absolute',
      height: `${LINE_PX}px`,
      borderRadius: inset ? '2px' : '',
      background: 'var(--tab-lit, var(--accent))',
      pointerEvents: 'none',
    });
    // At the end: the rows' tabs come from an {#each}, which keeps its own place at the start.
    row.append(ink);
    row.classList.add('inked');

    /** Where the line is, from the row's top; undefined before it has a place. */
    let at: number | undefined;
    const place = () => {
      const lit = row.querySelector<HTMLElement>(LIT);
      ink.hidden = !lit;
      if (!lit) return;
      const side = parseFloat(getComputedStyle(row).fontSize) * inset;
      // Not the row's bottom: a row that wraps has tabs on more than one line.
      const top = lit.offsetTop + lit.offsetHeight - LINE_PX;
      // Its first place is where the line starts, not a slide from the row's left end.
      ink.style.transition = top === at ? SLIDE : 'none';
      ink.style.left = `${lit.offsetLeft + side}px`;
      ink.style.width = `${Math.max(0, lit.offsetWidth - 2 * side)}px`;
      ink.style.top = `${top}px`;
      if (at !== undefined && top !== at) ink.animate([{ scale: '0 1' }, {}], { duration: GROW_MS, easing: EASING });
      at = top;
    };
    // The tabs too, not only the row: a tab renamed or a count that grows moves the others in a row as wide as before.
    const size = new ResizeObserver(place);
    const watch = () => {
      for (const tab of row.children) if (tab !== ink) size.observe(tab);
    };
    size.observe(row);
    watch();
    place();
    const lit = new MutationObserver((changes) => {
      if (changes.some((change) => change.type === 'childList')) watch();
      place();
    });
    lit.observe(row, {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current'],
      childList: true,
    });
    return () => {
      lit.disconnect();
      size.disconnect();
      ink.remove();
    };
  };
}
