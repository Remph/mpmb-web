/**
 * Whether the app may move things for this player: not when the device asks for less motion (Windows' "Animation
 * effects" off, iPadOS' Reduce Motion). The CSS side of the same rule is `@media (prefers-reduced-motion: ...)`; this is
 * for the movements a script drives (the hit points count, the dice tumble, the rest wave).
 */
export function motionOn(): boolean {
  return typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** How the page scrolls to something for the player: a glide, or a jump. Browsers glide even with less motion set. */
export const glideOrJump = (): ScrollBehavior => (motionOn() ? 'smooth' : 'instant');

/** How long a movement drawn by Svelte takes: none of it with less motion set, the thing is there (or gone) at once. */
export const motionMs = (ms: number): number => (motionOn() ? ms : 0);
