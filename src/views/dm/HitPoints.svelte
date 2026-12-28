<!--
  A monster's hit points in a fight: now and at most, temporary ones, a bar, and "− Damage", "+ Heal" and "Temp HP", which
  open one number field in place (Enter applies it). A switch under the field lets damage lower the maximum too, or healing
  raise it, as on a character's sheet. At 0 the monster is slain and its turns are skipped until it is healed. One without a
  hit point number has a button for that instead.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import type { Combatant } from '../../dm/encounter.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Switch from './Switch.svelte';

  interface Props {
    combatant: Combatant;
    d: DmTexts;
    t: Texts;
    /** Damage as a positive amount, healing as a negative one; `max`: the maximum goes down or up by it too. */
    onharm: (amount: number, max: boolean) => void;
    /** Temporary hit points: the new number, 0 for none. */
    ontemp: (temp: number) => void;
    /** The maximum is the normal one again. */
    onnormalmax: () => void;
    /** For one without hit points: it falls, or doesn't after all. */
    onfallen: (down: boolean) => void;
  }

  let { combatant, d, t, onharm, ontemp, onnormalmax, onfallen }: Props = $props();
  let mode: 'damage' | 'heal' | 'temp' | null = $state(null);
  let amount = $state('');
  /** The switch under the field. Off each time it opens: most damage leaves the maximum alone. */
  let changesMax = $state(false);

  const max = $derived(combatant.maxHp ?? 0);
  const normal = $derived(combatant.normalMax ?? max);
  const hp = $derived(combatant.hp ?? 0);
  const temp = $derived(combatant.temp ?? 0);
  const raised = $derived(max > normal);

  const PERCENT = 100;
  /** The bar is as long as the larger maximum: a raise is its blue end, and what is lowered is hatched there. */
  const part = (points: number) => `${(points / Math.max(max, normal, 1)) * PERCENT}%`;

  const down = $derived(combatant.hp === 0);
  const label = $derived(mode === 'temp' ? t.tempHpButton : mode === 'heal' ? d.heal : d.damage);

  /** As many digits as a phase's hit points take (MAX_PHASE_HP). */
  const MAX_DIGITS = 5;

  function open(next: 'damage' | 'heal' | 'temp') {
    changesMax = false;
    mode = next;
  }

  function apply(event: SubmitEvent) {
    event.preventDefault();
    const value = Number.parseInt(amount, 10);
    if (mode === 'temp' && value >= 0) ontemp(value);
    else if (mode !== 'temp' && value > 0) onharm(mode === 'heal' ? -value : value, changesMax);
    close();
  }

  /** The field starts empty the next time, also after Cancel: a number left in it would be added to. */
  function close() {
    mode = null;
    amount = '';
    void focusCard();
  }

  let group: HTMLElement | undefined = $state();
  /** What was pressed goes with its form or its line: the focus stays in the card. */
  async function focusCard() {
    await tick();
    group?.focus({ preventScroll: true });
  }
  function backToNormal() {
    onnormalmax();
    void focusCard();
  }
</script>

<div class="card">
  <div class="hp" role="group" aria-label={d.hitPoints} tabindex="-1" bind:this={group}>
    <span class="label">{d.hitPoints}</span>
    <p class="now">
      {#if combatant.maxHp === null}
        {#if !down}<b class="none">{d.noHitPoints}</b>{/if}
      {:else}
        <span class="sr">{fill(d.hpOf, { hp: combatant.hp ?? '–', max })}</span>
        <b aria-hidden="true">{combatant.hp ?? '–'}</b><small class={{ raised }} aria-hidden="true">{' / '}{max}</small>
        {#if temp > 0}<span class="temp">{fill(t.tempHp, { count: temp })}</span>{/if}
      {/if}
      {#if down}<em>{d.slain}</em>{/if}
    </p>
    {#if combatant.maxHp !== null}
      <div class="bar" aria-hidden="true">
        {#if raised}<span class="room" style:left={part(normal)}></span>{/if}
        <span class="filled" style:width={part(Math.min(hp, normal))}></span>
        {#if hp > normal}
          <span class="above" style:left={part(normal)} style:width={part(hp - normal)}></span>
        {/if}
        {#if max < normal}<span class="lost" style:width={part(normal - max)}></span>{/if}
      </div>
    {/if}
    {#if max !== normal}
      <div class={['changed', { raised }]}>
        <span>
          {fill(raised ? t.hpMaxRaised : t.hpMaxLowered, { count: Math.abs(max - normal) })}
          <small>· {fill(t.hpMaxNormal, { max: normal })}</small>
        </span>
        <button
          type="button"
          class="flush"
          aria-label={fill(raised ? t.hpMaxEndLabel : t.hpMaxRestoreLabel, { max: normal })}
          onclick={backToNormal}
        >
          {raised ? t.hpMaxEnd : t.hpMaxRestore}
        </button>
      </div>
    {/if}
    {#if combatant.maxHp === null}
      <div class="buttons">
        <button type="button" onclick={() => onfallen(!down)}>{down ? d.notSlain : d.markSlain}</button>
      </div>
    {:else if mode}
      <!-- svelte-ignore a11y_autofocus -->
      <form class="amount" onsubmit={apply}>
        <label>
          <span>{label}</span>
          <input
            bind:value={amount}
            inputmode="numeric"
            enterkeyhint="done"
            maxlength={MAX_DIGITS}
            aria-label={d.amount}
            autofocus
          />
        </label>
        <button type="submit" class="primary">{d.apply}</button>
        <button type="button" onclick={close}>{d.cancel}</button>
        {#if mode !== 'temp'}
          <div class="more">
            <!-- After the number and a tap here, Enter still applies it. -->
            <Switch
              enterSends
              label={mode === 'heal' ? t.raisesMax : t.lowersMax}
              on={changesMax}
              onchange={(on) => (changesMax = on)}
            />
          </div>
        {:else if temp > 0}
          <p class="more">{fill(d.tempReplaces, { count: temp })}</p>
        {/if}
      </form>
    {:else}
      <div class="buttons">
        <button type="button" class="hurt" onclick={() => open('damage')}>{d.damage}</button>
        <button type="button" class="heal" onclick={() => open('heal')}>{d.heal}</button>
        <button type="button" class="temp-hp" onclick={() => open('temp')}>{t.tempHpButton}</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .card {
    container: hit-points / inline-size;
  }

  .hp {
    display: grid;
    /* The number keeps its room: where the buttons don't fit beside it, their text wraps instead of lying over it. */
    grid-template-columns: minmax(min-content, 1fr) auto;
    grid-template-areas: 'label buttons' 'now buttons' 'bar bar' 'changed changed';
    align-items: center;
    gap: 0.125rem 0.75rem;
    outline: none;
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

  .now .temp {
    margin-left: 0.5rem;
    padding: 0.125rem 0.5rem;
    border-radius: 0.375rem;
    background: var(--temp-soft);
    color: var(--temp);
    font-size: 0.9375rem;
    font-weight: 700;
    vertical-align: 0.25rem;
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
    position: relative;
    grid-area: bar;
    height: 0.375rem;
    margin-top: 0.375rem;
    border-radius: 0.25rem;
    background: var(--surface);
    overflow: hidden;
  }

  .bar span {
    position: absolute;
    inset: 0 auto 0 0;
  }

  .bar .filled {
    background: var(--hp);
  }

  /* The end of the bar: the room a raise gives, tinted, and as far as hit points reach into it. */
  .bar .room,
  .bar .above {
    border-left: 2px solid var(--surface);
  }

  .bar .room {
    right: 0;
    background: color-mix(in srgb, var(--temp) 28%, transparent);
  }

  .bar .above {
    background: var(--temp);
  }

  /* What an attack took off the maximum: hatched, so it reads as gone for now, not as damage. */
  .bar .lost {
    inset: 0 0 0 auto;
    border-left: 2px solid var(--surface);
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--ink-muted) 55%, transparent) 0 3px,
      transparent 3px 6px
    );
  }

  .changed {
    display: flex;
    grid-area: changed;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: -0.5rem;
    color: var(--hp);
    font-size: 0.875rem;
    font-weight: 700;
  }

  /* A raised maximum has the colour of temporary hit points: both are extra ones for a while. */
  .changed.raised,
  .now small.raised {
    color: var(--temp);
  }

  .changed button {
    flex: none;
  }

  .changed small {
    color: var(--ink-muted);
    font-size: inherit;
    font-weight: 500;
    white-space: nowrap;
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

  .more {
    display: flex;
    flex-basis: 100%;
    justify-content: flex-end;
    margin: 0;
    color: var(--ink);
    font-size: 0.875rem;
  }

  /* A narrow card (phones, iPads): three buttons don't fit beside the numbers and share a row under the bar. */
  @container hit-points (max-width: 36rem) {
    .hp {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'label' 'now' 'bar' 'changed' 'buttons';
    }

    .buttons,
    .amount {
      justify-content: flex-start;
      margin-top: 0.5rem;
    }

    .buttons button {
      flex: 1 1 auto;
      padding: 0 0.625rem;
    }

    /* The field, "Übernehmen" and "Abbrechen" in one row on a phone. */
    .amount button {
      padding: 0 0.75rem;
    }

    input {
      width: 4.5rem;
    }

    .more {
      justify-content: flex-start;
    }
  }
</style>
