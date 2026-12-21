<!-- "Right now": the effect switches, the conditions, Heroic Inspiration and the reaction, with their windows. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Edge } from '../../play/edge.ts';
  import { effectName, effectSummary } from '../../play/effect-text.ts';
  import { effectOn, toggle } from '../../play/effects.ts';
  import type { Effect } from '../../play/effects.ts';
  import { CONDITIONS, readConditions, readToggles } from '../../play/read.ts';
  import type { Condition } from '../../play/read.ts';
  import { exhaustionSteps } from '../../play/write.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Step } from '../../session.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import EffectsWindow from './EffectsWindow.svelte';
  import Stepper from './Stepper.svelte';

  interface Props {
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** False on a phone's other tabs: no card there, while a window opened from it stays. */
    shown: boolean;
    effects: Effect[];
    /** `acEdge` only when an effect changed the "attacks against you" mark. */
    oneffects: (effects: Effect[], acEdge?: Edge) => void;
    acEdge: Edge;
    t: Texts;
  }

  let { fields, disabled, change, shown, effects, oneffects, acEdge, t }: Props = $props();

  const conditions = $derived(readConditions(fields));
  const toggles = $derived(readToggles(fields));
  let picking = $state(false);
  const conditionName = (c: Condition): string => t[`condition${c}`];

  // Effects: one tap writes a feature's changes into the sheet, the next takes them out.
  let editingEffects = $state(false);
  let effectsButton: HTMLButtonElement | undefined = $state();
  async function closeEffects() {
    editingEffects = false;
    await tick();
    effectsButton?.focus();
  }
  /** By id, from the list as it is now (see toggle in effects.ts): quick taps each see the one before. */
  function toggleEffect(id: string) {
    const { steps, effects: next, acEdge: edge } = toggle(fields, effects, id, acEdge);
    if (steps.length) change(steps);
    oneffects(next, edge !== acEdge ? edge : undefined);
  }
  /** The window's quick change: saved with the window's list, and switched on at once. */
  function switchQuickOn(list: Effect[], quick: Effect) {
    const { steps, effects: next, acEdge: edge } = toggle(fields, [...list, quick], quick.id, acEdge);
    if (steps.length) change(steps);
    oneffects(next, edge !== acEdge ? edge : undefined);
  }
  const quickOn = $derived(effects.some((e) => e.quick));
  const effectsOn = $derived(effects.filter(effectOn));
</script>

{#if shown}
  <!--
  "Right now": what is on at the moment, in one card, since each part is usually
  empty: the effect switches, the conditions, then Heroic Inspiration and the reaction. The summary of an
  effect that is on sits between them, so with nothing on all of it is one row of chips.
-->
  <section class="panel" aria-labelledby="now-title">
    <div class="head">
      <h2 id="now-title">{t.rightNow}</h2>
      {#if effects.length}
        <button
          type="button"
          class="change"
          aria-label={t.effectsChangeLabel}
          aria-haspopup="dialog"
          {disabled}
          bind:this={effectsButton}
          onclick={() => (editingEffects = true)}
        >
          {t.effectsChange}
        </button>
      {/if}
    </div>
    <div class="chips">
      {#each effects as effect (effect.id)}
        <button
          type="button"
          class="chip switch"
          class:on={effectOn(effect)}
          aria-pressed={effectOn(effect)}
          {disabled}
          onclick={() => toggleEffect(effect.id)}
        >
          <span class="dot" aria-hidden="true"></span>{effectName(effect, t)}
        </button>
      {/each}
      {#if !effects.length}
        <button
          type="button"
          class="chip add"
          aria-haspopup="dialog"
          {disabled}
          bind:this={effectsButton}
          onclick={() => (editingEffects = true)}
        >
          + {t.addEffect}
        </button>
      {/if}
      {#each conditions.active as c (c)}
        <button
          type="button"
          class="chip cond"
          aria-label={fill(t.removeCondition, { name: conditionName(c) })}
          {disabled}
          onclick={() => change([{ click: `Condition.${c}` }])}
        >
          {conditionName(c)} ✕
        </button>
      {/each}
      {#if conditions.exhaustion > 0}
        <button type="button" class="chip cond" aria-haspopup="dialog" {disabled} onclick={() => (picking = true)}>
          {t.exhaustion}
          {conditions.exhaustion}
        </button>
      {/if}
      <button
        type="button"
        class="chip add"
        aria-label={t.addCondition}
        aria-haspopup="dialog"
        {disabled}
        onclick={() => (picking = true)}
      >
        + {t.addConditionShort}
      </button>
      {#each effectsOn as effect (effect.id)}
        <p class="effect-on">{effectSummary(effect, fields, t)}</p>
      {/each}
      <!--
      The browser ticks the box and the click toggles the sheet's field, so both agree. (Cancelling the
      click instead left the box unticked: the browser undid its tick after the sheet's answer had arrived.)
    -->
      <label class="chip tick" class:ticked={toggles.inspiration}>
        <input
          type="checkbox"
          checked={toggles.inspiration}
          {disabled}
          onchange={() => change([{ click: 'Inspiration' }])}
        />
        {t.inspirationShort}
      </label>
      <label class="chip tick" class:ticked={toggles.reactionUsed}>
        <input
          type="checkbox"
          checked={toggles.reactionUsed}
          {disabled}
          onchange={() => change([{ click: 'Reaction Used This Round' }])}
        />
        {t.reactionUsed}
      </label>
    </div>
  </section>
{/if}

{#if editingEffects}
  <!-- The quick change stays out of the window's list; Apply keeps it as it is. -->
  <EffectsWindow
    effects={effects.filter((e) => !e.quick)}
    {fields}
    {quickOn}
    onsave={(list) => oneffects([...list, ...effects.filter((e) => e.quick)])}
    onquick={switchQuickOn}
    onclose={() => void closeEffects()}
    {t}
  />
{/if}

{#if picking}
  <Modal title={t.conditions} onescape={() => (picking = false)} closeLabel={t.close}>
    <div class="chips">
      {#each CONDITIONS as c (c)}
        <button
          type="button"
          class="chip"
          class:on={conditions.active.includes(c)}
          aria-pressed={conditions.active.includes(c)}
          {disabled}
          onclick={() => change([{ click: `Condition.${c}` }])}
        >
          {conditionName(c)}
        </button>
      {/each}
    </div>
    <div class="exhaustion">
      <span>{t.exhaustion}</span>
      <Stepper
        text={String(conditions.exhaustion)}
        name={t.exhaustion}
        canLess={conditions.exhaustion > 0}
        canMore={conditions.exhaustion < 6}
        {disabled}
        onless={() => change(exhaustionSteps(conditions.exhaustion - 1))}
        onmore={() => change(exhaustionSteps(conditions.exhaustion + 1))}
        {t}
      />
    </div>
  </Modal>
{/if}

<style>
  section {
    margin-bottom: 0.625rem;
  }

  .panel {
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .chip.switch {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  /* The switch's state in form as well as colour: an empty ring when off, a filled dot when on. */
  .dot {
    width: 0.75rem;
    height: 0.75rem;
    border: 2px solid currentColor;
    border-radius: 50%;
  }

  .chip.on .dot {
    background: currentColor;
  }

  /* "Change" in the card's head: a quiet button, so the switches stay the main thing here. */
  .change {
    min-height: 44px;
    margin: -0.5rem -0.25rem 0 0;
    border-color: transparent;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  /* A line of its own between the chips: the toggles after it start a new row. */
  .effect-on {
    flex-basis: 100%;
    margin: 0.125rem 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* A condition in the hit points' red: it is bad news, unlike an effect that is on. */
  .chip.cond,
  .chip.cond:not(:disabled):hover {
    border-color: var(--hp);
    background: var(--hp-soft);
    color: var(--hp);
    font-weight: 700;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .chip {
    border-radius: 22px;
    font-weight: 500;
  }

  .chip.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  .chip.add {
    border-style: dashed;
    color: var(--ink-muted);
  }

  /* Heroic Inspiration and the reaction: chips that tick, the box inside so the whole chip is the tap area. */
  .tick {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0 0.875rem;
    border: 1px solid var(--line);
    background: var(--surface);
    cursor: pointer;
  }

  .tick input {
    width: 1.125rem;
    height: 1.125rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .tick.ticked {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  .tick:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .tick:has(input:disabled) {
    cursor: default;
    opacity: 0.6;
  }

  .exhaustion {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 1rem;
    font-weight: 700;
  }
</style>
