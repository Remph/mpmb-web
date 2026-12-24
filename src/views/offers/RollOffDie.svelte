<!--
  One player's d20 in a roll-off, "dice-twenty-faces-twenty" by Delapouite (game-icons.net, CC BY 3.0) with the numbers
  left out: grey while it waits, in the item's colour with its number once rolled, filled for the winner. A roll that
  comes in while the die is on screen rolls in and tumbles; one that was there before stands still.
-->
<script module lang="ts">
  import { FreshRolls } from '../../offers/fresh-rolls.ts';

  /** One for all windows: a die that waited in one can land in the next. */
  const rolls = new FreshRolls();

  const SIDES =
    'M248.0 20.3L72.3 132.6L248.0 128.8zM264.0 20.3L264.0 128.8L439.7 132.6zM241.9 144.9L55.4 149.0L126.6 341.9z' +
    'M270.1 144.9L385.4 341.9L456.6 149.0zM52.0 186.0L52.0 359.2L113.9 353.5zM460.0 186.0L398.1 353.5L460.0 359.2z' +
    'M143.2 368.6L256.0 491.7L368.8 368.6zM122.0 369.0L68.0 374.0L209.0 464.0zM390.0 369.0L444.0 374.0L303.0 464.0z';
  const FRONT = 'M256.0 152.4L138.9 352.6L373.1 352.6z';
</script>

<script lang="ts">
  import { ROLL_SIDES } from '../../offers/protocol.ts';
  import Tumble from '../play/Tumble.svelte';

  interface Props {
    /** Whose die in which round of which hand-out. */
    id: string;
    roll: number | null;
    won: boolean;
  }

  let { id, roll, won }: Props = $props();
  // Every read of the list brings the same rolls as new objects. These two only change when their value does, so a
  // read that comes in while a die tumbles doesn't ask again and stop it.
  const die = $derived(id);
  const number = $derived(roll);
  const fresh = $derived(number !== null && rolls.isNew(die, performance.now()));
  $effect(() => {
    if (number === null) rolls.waiting(die);
  });
</script>

<span class={['die', { waiting: number === null, won }]}>
  {#key number}
    <svg viewBox="40 8 432 496" class={{ fresh }} aria-hidden="true">
      <path class="sides" d={SIDES} />
      <path class="front" d={FRONT} />
    </svg>
    {#if number !== null}
      <b>
        {#if fresh}<Tumble total={number} sides={ROLL_SIDES} />{:else}{number}{/if}
      </b>
    {/if}
  {/key}
</span>

<style>
  .die {
    --face: color-mix(in srgb, var(--tone) 62%, var(--surface));
    display: grid;
    place-items: center;
    width: var(--die);
    aspect-ratio: 432 / 496;
  }

  .die > * {
    grid-area: 1 / 1;
  }

  svg {
    width: 100%;
    height: 100%;
  }

  .sides {
    fill: var(--face);
  }

  .front {
    fill: var(--surface);
    stroke: var(--face);
    stroke-width: 12;
    stroke-linejoin: round;
  }

  /* The front face is a triangle: the number sits in its wide lower half. */
  b {
    margin-top: 14%;
    font-size: calc(var(--die) * 0.29);
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .waiting {
    --face: color-mix(in srgb, var(--ink-muted) 32%, var(--surface));
  }

  .won {
    --face: var(--tone);
  }

  .won .front {
    fill: var(--tone);
  }

  .won b {
    color: var(--surface);
  }

  @media (prefers-reduced-motion: no-preference) {
    .fresh {
      animation: roll-in 450ms cubic-bezier(0.2, 0.7, 0.3, 1.1);
    }

    @keyframes roll-in {
      from {
        rotate: -300deg;
        translate: -1.5rem -1rem;
      }
    }
  }
</style>
