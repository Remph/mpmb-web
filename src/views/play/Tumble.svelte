<!--
  The dice card's total, and the number on a die of a roll-off: it tumbles through a few numbers for about 0.4 s before
  it lands, like dice on the table, then settles with a small bounce. Mounted anew for every roll (the card's {#key dice.count}), so each roll tumbles once. A
  device set to reduce motion gets the result at once. Screen readers get only the result: the page reads it out
  (CharacterView's live line), and the number is hidden from them while it tumbles.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { motionOn } from '../../motion.ts';
  import { tumbleFrames } from '../../dice/tumble.ts';

  interface Props {
    total: number;
    /** "+" before a heal. */
    prefix?: string;
    /** A single die: how many sides it has, so it tumbles through its own numbers. */
    sides?: number;
  }

  let { total, prefix = '', sides }: Props = $props();
  /** The number on screen while it tumbles; null once it has landed. */
  let rolling: number | null = $state(null);
  let landed = $state(false);

  const FRAMES = 8;
  const FRAME_MS = 50;

  onMount(() => {
    if (!motionOn()) return;
    const frames = tumbleFrames(total, FRAMES, Math.random, sides);
    rolling = frames.shift() ?? null;
    const timer = setInterval(() => {
      const next = frames.shift();
      if (next !== undefined) {
        rolling = next;
        return;
      }
      clearInterval(timer);
      rolling = null;
      landed = true;
    }, FRAME_MS);
    return () => clearInterval(timer);
  });
</script>

<span class="shown" class:rolling={rolling !== null} class:landed aria-hidden={rolling !== null ? 'true' : undefined}>
  {prefix}{rolling ?? total}
</span>

<style>
  .shown {
    display: inline-block;
  }

  /* Paler while it tumbles, so a glance can't take a passing number for the result. */
  .rolling {
    opacity: 0.55;
  }

  @media (prefers-reduced-motion: no-preference) {
    .landed {
      animation: land 260ms cubic-bezier(0.3, 1.8, 0.5, 1);
    }

    @keyframes land {
      from {
        scale: 0.7;
      }
    }
  }
</style>
