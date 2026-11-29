/**
 * Whether the app may move things for this player: not when the device asks for less motion (Windows' "Animation
 * effects" off, iPadOS' Reduce Motion). The CSS side of the same rule is `@media (prefers-reduced-motion: ...)`; this is
 * for the movements a script drives (the hit points count, the dice tumble, the rest wave).
 */
export function motionOn(): boolean {
  return typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
