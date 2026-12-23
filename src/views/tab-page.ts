/**
 * Motion: what a row of tabs switches fades up as it comes in, the same movement as a character's tabs (`tab-in` in
 * CharacterView). A Svelte action on the element around the page. It moves only when another tab opens, not when the
 * page is first drawn, and the element stays: nothing in it is drawn anew for the movement.
 */
import { motionOn } from '../motion.ts';

interface TabPage {
  /** The open tab. */
  tab: string | number;
  /** What the tabs belong to, where that can change under them: another monster's first phase is not a switched tab. */
  of?: string;
}

export function tabPage(node: HTMLElement, now: TabPage): { update(next: TabPage): void } {
  let moving: Animation | undefined;
  return {
    update(next) {
      const switched = next.tab !== now.tab && next.of === now.of;
      now = next;
      if (!switched || !motionOn()) return;
      moving?.cancel();
      moving = node.animate([{ opacity: 0, translate: '0 0.375rem' }, {}], { duration: 180, easing: 'ease-out' });
    },
  };
}
