<!-- "Right now": the effect switches, the conditions, Heroic Inspiration and the reaction, with their windows. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Edge } from '../../play/edge.ts';
  import { effectChanges, effectName } from '../../play/effect-text.ts';
  import { effectOn, toggle } from '../../play/effects.ts';
  import type { Effect } from '../../play/effects.ts';
  import { CONDITIONS, readConditions, readToggles } from '../../play/read.ts';
  import type { Condition } from '../../play/read.ts';
  import { exhaustionSteps } from '../../play/write.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Step } from '../../session.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import EffectsWindow from './EffectsWindow.svelte';
  import NowTile from './NowTile.svelte';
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
    // Switched off, a quick change is gone and its tile with it: the keyboard's place moves on, as for a condition.
    if (!next.some((e) => e.id === id)) effectsButton?.focus({ preventScroll: true });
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

  let addButton: HTMLButtonElement | undefined = $state();
  /**
   * The tile goes away with the condition: the keyboard's place moves to the button that puts one on. Without scrolling:
   * on a phone that button may be above the screen, and the page would jump up under the thumb.
   */
  function removeCondition(c: Condition) {
    addButton?.focus({ preventScroll: true });
    change([{ click: `Condition.${c}` }]);
  }
</script>

{#if shown}
  <!--
  "Right now": what is on at the moment, in one card, since each part is usually empty. Heroic Inspiration and the
  reaction always stand first, so they keep their place; then the conditions, then the effect switches, each with what
  it changes.
-->
  <section class="panel" aria-labelledby="now-title">
    <div class="head">
      <h2 id="now-title">{t.rightNow}</h2>
      <div class="actions">
        <button
          type="button"
          class="plus"
          aria-label={t.addCondition}
          aria-haspopup="dialog"
          {disabled}
          bind:this={addButton}
          onclick={() => (picking = true)}
        >
          + {t.addConditionShort}
        </button>
        <button
          type="button"
          class="plus"
          aria-label={effects.length ? t.effectsChangeLabel : undefined}
          aria-haspopup="dialog"
          {disabled}
          bind:this={effectsButton}
          onclick={() => (editingEffects = true)}
        >
          {effects.length ? t.effectsTitle : `+ ${t.addEffect}`}
        </button>
      </div>
    </div>
    <div class="now-tiles">
      <NowTile
        tone="gold"
        name={t.inspirationShort}
        note={toggles.inspiration ? t.nowReady : t.nowNone}
        quietNote
        on={toggles.inspiration}
        pressed={toggles.inspiration}
        {disabled}
        onclick={() => change([{ click: 'Inspiration' }])}
      />
      <!-- The sheet's box says "used", so that is what a press means; the colour shows that there is one left. -->
      <NowTile
        tone="reaction"
        name={t.reaction}
        note={toggles.reactionUsed ? t.nowUsed : t.nowReady}
        quietNote
        on={!toggles.reactionUsed}
        pressed={toggles.reactionUsed}
        label={t.reactionUsed}
        {disabled}
        onclick={() => change([{ click: 'Reaction Used This Round' }])}
      />
      {#each conditions.active as c (c)}
        <NowTile
          tone="bad"
          name={conditionName(c)}
          label={fill(t.removeCondition, { name: conditionName(c) })}
          removes
          on
          {disabled}
          onclick={() => removeCondition(c)}
        />
      {/each}
      {#if conditions.exhaustion > 0}
        <NowTile
          tone="bad"
          name={t.exhaustion}
          value={conditions.exhaustion}
          opens
          on
          {disabled}
          onclick={() => (picking = true)}
        />
      {/if}
      {#each effects as effect (effect.id)}
        <NowTile
          tone="good"
          name={effectName(effect, t)}
          note={effectOn(effect) ? effectChanges(effect, fields, t) : t.switchOff}
          quietNote={!effectOn(effect)}
          on={effectOn(effect)}
          pressed={effectOn(effect)}
          {disabled}
          onclick={() => toggleEffect(effect.id)}
        />
      {/each}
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
    <div class="now-tiles all">
      {#each CONDITIONS as c (c)}
        <NowTile
          tone="bad"
          name={conditionName(c)}
          on={conditions.active.includes(c)}
          pressed={conditions.active.includes(c)}
          {disabled}
          onclick={() => change([{ click: `Condition.${c}` }])}
        />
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

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 0.5rem;
  }

  h2 {
    margin: 0 0 0.25rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .actions {
    display: flex;
    margin: -0.5rem -0.375rem 0 auto;
  }

  .actions button {
    padding: 0 0.375rem;
    font-size: 0.875rem;
    white-space: nowrap;
  }

  /* Two beside each other in the laptop's left column, three on a phone. */
  .now-tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.6rem, 1fr));
    gap: 0.375rem;
  }

  .now-tiles.all {
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
  }

  .exhaustion {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 1rem;
    font-weight: 700;
  }
</style>
