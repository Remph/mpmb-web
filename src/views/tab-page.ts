/**
 * Motion: what a row of tabs switches fades up as it comes in, the same movement as a character's tabs (`tab-in` in
 * CharacterView). A Svelte attachment on the element around the page. It moves only when another tab opens, not when the
 * page is first drawn, and the element stays: nothing in it is drawn anew for the movement.
 *
 * What is open comes as a function: Svelte runs the inner function again when what it reads changes, and what was open
 * before is kept outside of it. Given as a value, every switch would start afresh and nothing would ever move.
 */
import type { Attachment } from 'svelte/attachments';
import { motionOn } from '../motion.ts';

interface TabPage {
  /** The open tab. */
  tab: string | number;
  /** What the tabs belong to, where that can change under them: another monster's first phase is not a switched tab. */
  of?: string;
}

export function tabPage(open: () => TabPage): Attachment<HTMLElement> {
  let before: TabPage | undefined;
  let moving: Animation | undefined;
  return (node) => {
    const now = open();
    const switched = before !== undefined && now.tab !== before.tab && now.of === before.of;
    before = now;
    if (!switched || !motionOn()) return;
    moving?.cancel();
    moving = node.animate([{ opacity: 0, translate: '0 0.375rem' }, {}], { duration: 180, easing: 'ease-out' });
  };
}
