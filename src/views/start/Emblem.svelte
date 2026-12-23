<!-- The class emblem on a slab without a portrait, and the game master's dragon: large, pale, behind the text. -->
<script lang="ts">
  import OUTLINES from '../../start/emblems.json' with { type: 'json' };
  import type { Emblem } from '../../start/emblems.ts';

  interface Props {
    emblem: Emblem;
  }

  let { emblem }: Props = $props();
</script>

<svg viewBox="0 0 512 512" aria-hidden="true"><path d={OUTLINES[emblem]} /></svg>

<style>
  svg {
    position: absolute;
    top: var(--emblem-top, -8%);
    right: 1.5rem;
    height: var(--emblem-height, 92%);
    aspect-ratio: 1;
    overflow: visible;
    fill: var(--on-fill);
    opacity: 0.2;
    /* Hardly there behind the text, which needs its contrast. */
    mask-image: var(--emblem-fade, linear-gradient(180deg, black 30%, rgb(0 0 0 / 0.35) 75%));
  }
</style>
