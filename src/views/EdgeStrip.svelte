<!--
  A strip along the top of the page, on phones along the bottom above the places, in reach of the thumb: "Your turn"
  (TurnBar) and a new version of the app (NewVersionBar). It covers nothing, interrupts with no window, and can be hidden.
-->
<script module lang="ts">
  /** The strips on screen with their heights: while one slides out, the next may be sliding in. */
  const heights = new Map<HTMLElement, number>();

  function showRoom(): void {
    const root = document.documentElement.style;
    if (heights.size) root.setProperty('--turn-height', `${Math.max(...heights.values())}px`);
    else root.removeProperty('--turn-height');
  }

  /**
   * Its height on screen (a long name wraps to two lines), as room for what shares its edge (app.css). Followed on the
   * element itself, so the room grows and shrinks with the strip while it slides. The observer tells the first height
   * too, before anything is painted. Measured right here it was the full one, before the slide begins: what is as tall
   * as the window minus the strip shrank for that moment, and a page scrolled to its end jumped up by it.
   */
  function keepRoom(strip: HTMLElement): () => void {
    const watch = new ResizeObserver(() => {
      heights.set(strip, strip.offsetHeight);
      showRoom();
    });
    watch.observe(strip, { box: 'border-box' });
    return () => {
      watch.disconnect();
      heights.delete(strip);
      showRoom();
    };
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { slide } from 'svelte/transition';
  import { motionMs } from '../motion.ts';

  interface Props {
    children: Snippet;
    /** Filled with the accent: it is about right now. */
    strong?: boolean;
    /** What the ✕ says, and does. */
    hideLabel: string;
    onhide: () => void;
  }

  let { children, strong = false, hideLabel, onhide }: Props = $props();

  /** Motion: the strip slides in from its edge and out again, and the page glides along instead of dropping. */
  const SLIDE_MS = 280;
</script>

<div class={['edge-strip', { strong }]} {@attach keepRoom} transition:slide={{ duration: motionMs(SLIDE_MS) }}>
  <div class="line">
    {@render children()}
    <button type="button" class="boxed hide" aria-label={hideLabel} title={hideLabel} onclick={onhide}>
      <span aria-hidden="true">✕</span>
    </button>
  </div>
</div>

<style>
  .edge-strip {
    position: sticky;
    z-index: 30;
    top: 0;
    /* While it slides, its line keeps to the strip's moving edge, so it comes in with it. */
    display: flex;
    align-items: flex-end;
    padding: 0 max(0.25rem, env(safe-area-inset-right)) 0 max(1rem, env(safe-area-inset-left));
    border-bottom: 2px solid var(--accent);
    background: var(--surface);
    color: var(--ink);
  }

  .line {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
  }

  .edge-strip.strong {
    background: var(--accent);
    color: var(--on-accent);
  }

  .hide {
    display: grid;
    flex: none;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: 1rem;
  }

  /* Phones: at the bottom, on the places where a character has them, else at the edge of the screen. */
  @media (max-width: 699px) {
    .edge-strip {
      position: fixed;
      z-index: 6;
      align-items: flex-start;
      top: auto;
      right: 0;
      bottom: 0;
      left: 0;
      padding-bottom: env(safe-area-inset-bottom);
      border-top: 2px solid var(--accent);
      border-bottom: 0;
    }

    :global(body:has(.tabbar)) .edge-strip {
      bottom: calc(var(--tab-bar-height) + 1px + env(safe-area-inset-bottom));
      padding-bottom: 0;
    }
  }
</style>
