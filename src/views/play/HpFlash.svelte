<!--
  The glow of a hit points card after a change (hp-motion.svelte.ts). It lies on the card's own colour but under its text
  and buttons, and it is opaque: a see-through green over the red card made grey, and it dimmed the buttons.
  The card around it is placed (`position`) and keeps its layers to itself (`isolation: isolate`, or a `z-index`).
-->
<script lang="ts">
  import type { HpMotion } from './hp-motion.svelte.ts';

  let { motion }: { motion: HpMotion } = $props();
</script>

{#key motion.flashKey}{#if motion.flash}<span class="flash {motion.flash}" aria-hidden="true"></span>{/if}{/key}

<style>
  .flash {
    position: absolute;
    z-index: -1;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    opacity: 0;
  }

  .hurt {
    background: color-mix(in srgb, var(--hp) 34%, var(--surface));
  }

  .healed {
    background: color-mix(in srgb, var(--ok) 30%, var(--surface));
  }

  @media (prefers-reduced-motion: no-preference) {
    .flash {
      animation: hp-flash 900ms ease-in;
    }

    @keyframes hp-flash {
      from {
        opacity: 1;
      }
    }
  }
</style>
