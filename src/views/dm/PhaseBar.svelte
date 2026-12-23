<!--
  A boss's phases in a fight, under its hit points: which one it is in, a button that starts the next, and a quiet way back
  for one started too early.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Combatant } from '../../dm/encounter.ts';
  import type { Monster, Phase } from '../../dm/monster.ts';
  import { phaseAt } from '../../dm/phases.ts';
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    monster: Monster;
    combatant: Combatant;
    onstart: (phase: Phase) => void;
    onback: () => void;
    d: DmTexts;
  }

  let { monster, combatant, onstart, onback, d }: Props = $props();

  const at = $derived(phaseAt(monster, combatant));
  const now = $derived(monster.phases?.[at]);
  const next = $derived(monster.phases?.[at + 1]);
  const since = $derived(combatant.phases.findLast((started) => started.id === now?.id)?.round);
  /** The first block counts as phase 1, so the first of `monster.phases` is phase 2. */
  const FIRST = 2;
  const label = (plain: string, named: string, index: number, phase: Phase) =>
    fill(phase.name ? named : plain, { number: index + FIRST, name: phase.name });

  /** The buttons change under the finger, so a second tap this soon after the first (ms) was meant for the first. */
  const PAUSE = 600;
  let changedAt = -Infinity;

  let bar: HTMLElement | undefined = $state();
  async function go(change: () => void) {
    if (performance.now() - changedAt < PAUSE) return;
    changedAt = performance.now();
    change();
    // The tapped button is gone or says something else now: the focus goes to the bar, not lost.
    await tick();
    bar?.focus({ preventScroll: true });
  }
</script>

<div class="phase" tabindex="-1" role="group" aria-label={d.phases} bind:this={bar}>
  <p role="status">
    {#if now}<b>{label(d.phase, d.phaseNamed, at, now)}</b> {fill(d.sinceRound, { round: since ?? '–' })}{/if}
  </p>
  {#if now}
    <button type="button" class="quiet" onclick={() => go(onback)}>
      {fill(d.backToPhase, { number: at + FIRST - 1 })}
    </button>
  {/if}
  {#if next}
    <button type="button" class="next" onclick={() => go(() => onstart(next))}>
      {label(d.startPhase, d.startPhaseNamed, at + 1, next)}
    </button>
  {/if}
</div>

<style>
  .phase {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    margin-top: 0.5rem;
    color: var(--ink);
    outline: none;
  }

  p {
    flex: 1 1 12rem;
    margin: 0;
    overflow-wrap: anywhere;
  }

  /* Out of the row, but there: a screen reader reads out only a status it knew before its words came. */
  p:empty {
    position: absolute;
  }

  /* On a line of its own under the phase it is in. */
  .next {
    padding-block: 0.375rem;
    border-color: var(--hp);
    color: var(--hp);
    overflow-wrap: anywhere;
    font-weight: 700;
  }

  .quiet + .next {
    flex-basis: 100%;
  }
</style>
