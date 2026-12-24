<!--
  A monster's hit points in a fight: now and at full, a bar, and "− Damage" / "+ Heal", which open one number field
  in place (Enter applies it). At 0 the monster is slain and its turns are skipped until it is healed. One without a
  hit point number has a button for that instead.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Combatant } from '../../dm/encounter.ts';
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    combatant: Combatant;
    d: DmTexts;
    /** Damage as a positive amount, healing as a negative one. */
    onharm: (amount: number) => void;
    /** For one without hit points: it falls, or doesn't after all. */
    onfallen: (down: boolean) => void;
  }

  let { combatant, d, onharm, onfallen }: Props = $props();
  let mode: 'damage' | 'heal' | null = $state(null);
  let amount = $state('');

  const PERCENT = 100;
  const filled = $derived(
    combatant.hp !== null && combatant.maxHp ? Math.round((combatant.hp / combatant.maxHp) * PERCENT) : 0,
  );

  const down = $derived(combatant.hp === 0);

  function apply(event: SubmitEvent) {
    event.preventDefault();
    const value = Number.parseInt(amount, 10);
    if (!Number.isNaN(value) && value > 0) onharm(mode === 'heal' ? -value : value);
    close();
  }

  /** The field starts empty the next time, also after Cancel: a number left in it would be added to. */
  function close() {
    mode = null;
    amount = '';
  }
</script>

<div class="hp">
  <span class="label">{d.hitPoints}</span>
  <p class="now">
    {#if combatant.maxHp === null}
      {#if !down}<b class="none">{d.noHitPoints}</b>{/if}
    {:else}
      <span class="sr">{fill(d.hpOf, { hp: combatant.hp ?? '–', max: combatant.maxHp })}</span>
      <b aria-hidden="true">{combatant.hp ?? '–'}</b><small aria-hidden="true">{' / '}{combatant.maxHp}</small>
    {/if}
    {#if down}<em>{d.slain}</em>{/if}
  </p>
  {#if combatant.maxHp !== null}
    <div class="bar" aria-hidden="true"><span style:width="{filled}%"></span></div>
  {/if}
  {#if combatant.maxHp === null}
    <div class="buttons">
      <button type="button" onclick={() => onfallen(!down)}>{down ? d.notSlain : d.markSlain}</button>
    </div>
  {:else if mode}
    <!-- svelte-ignore a11y_autofocus -->
    <form class="amount" onsubmit={apply}>
      <label>
        <span>{mode === 'heal' ? d.heal : d.damage}</span>
        <input bind:value={amount} inputmode="numeric" enterkeyhint="done" aria-label={d.amount} autofocus />
      </label>
      <button type="submit" class="primary">{d.apply}</button>
      <button type="button" onclick={close}>{d.cancel}</button>
    </form>
  {:else}
    <div class="buttons">
      <button type="button" class="hurt" onclick={() => (mode = 'damage')}>{d.damage}</button>
      <button type="button" class="heal" onclick={() => (mode = 'heal')}>{d.heal}</button>
    </div>
  {/if}
</div>

<style>
  .hp {
    display: grid;
    /* The number keeps its room: on a narrow phone the button's text wraps instead of lying over it. */
    grid-template-columns: minmax(min-content, 1fr) auto;
    grid-template-areas: 'label buttons' 'now buttons' 'bar bar';
    align-items: center;
    gap: 0.125rem 0.75rem;
  }

  .label {
    grid-area: label;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
  }

  .now {
    white-space: nowrap;
    grid-area: now;
    margin: 0;
    color: var(--hp);
    line-height: 1;
  }

  .now b {
    font-size: 2.25rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }

  .now b.none {
    color: var(--ink-muted);
    font-size: 1rem;
    letter-spacing: 0;
    line-height: 1.2;
  }

  .now small {
    color: var(--ink-muted);
    font-size: 1rem;
    font-weight: 700;
  }

  .now em {
    margin-left: 0.5rem;
    color: var(--ink);
    font-size: 0.875rem;
    font-style: normal;
    font-weight: 700;
  }

  /* Without a number "Slain" stands alone, where the number would. */
  .now em:first-child {
    margin-left: 0;
    font-size: 1rem;
  }

  .bar {
    grid-area: bar;
    height: 0.375rem;
    margin-top: 0.375rem;
    border-radius: 0.25rem;
    background: var(--surface);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--hp);
  }

  .buttons,
  .amount {
    grid-area: buttons;
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: flex-end;
    gap: 0.375rem;
  }

  /* Three digits of three have to fit beside them on a phone. */
  @media (width < 700px) {
    .buttons button {
      padding: 0 0.625rem;
    }
  }

  .amount label {
    display: grid;
    gap: 0.125rem;
  }

  .amount span {
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
  }

  input {
    width: 5.5rem;
    min-height: var(--tap);
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1.125rem;
    font-weight: 700;
    text-align: center;
  }
  /* Read aloud, not shown: the numbers say "of" in words for a screen reader. */
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
