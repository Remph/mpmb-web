<!--
  A monster's hit points in a fight: now and at full, a bar, and "− Damage" / "+ Heal", which open one number field
  in place (Enter applies it). At 0 the monster is slain and its turns are skipped until it is healed. One without a
  hit point number has a button for that instead.
-->
<script lang="ts">
  import { fill, type Texts } from '../../i18n.ts';
  import NumberPad from '../play/NumberPad.svelte';
  import Switch from './Switch.svelte';
  import type { Combatant } from '../../dm/encounter.ts';
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    combatant: Combatant;
    d: DmTexts;
    t: Texts;
    /** Damage as a positive amount, healing as a negative one. */
    onharm: (amount: number, max: boolean) => void;
    ontemp: (amount: number) => void;
    onnormalmax: () => void;
    /** For one without hit points: it falls, or doesn't after all. */
    onfallen: (down: boolean) => void;
  }

  let { combatant, d, t, onharm, ontemp, onnormalmax, onfallen }: Props = $props();
  // mock-hp: today | a (in place) | b (the sheet's window)
  const mock = localStorage.getItem('mock-hp') ?? 'a';
  let mode: 'damage' | 'heal' | 'temp' | null = $state(null);
  let max = $state(false);
  const top = $derived(combatant.maxHp ?? 0);
  const normal = $derived(combatant.normalMax ?? top);
  const temp = $derived(combatant.temp ?? 0);
  /** The bar is as long as the larger maximum: a raise is its blue end, a lowered part is hatched. */
  const whole = $derived(Math.max(top, normal));
  const part = (n: number) => `${whole ? Math.max(0, Math.min(100, (n / whole) * 100)) : 0}%`;
  let amount = $state('');

  const REPLACES = { en: 'Replaces the {count} it has', de: 'Ersetzt die {count} von jetzt' };
  const down = $derived(combatant.hp === 0);

  function apply(event: SubmitEvent) {
    event.preventDefault();
    const value = Number.parseInt(amount, 10);
    if (!Number.isNaN(value)) take(value);
    else close();
  }

  function take(value: number) {
    if (mode === 'temp') ontemp(value);
    else if (value > 0) onharm(mode === 'heal' ? -value : value, max);
    close();
  }

  function start(next: typeof mode) {
    max = false;
    mode = next;
  }

  /** The field starts empty the next time, also after Cancel: a number left in it would be added to. */
  function close() {
    mode = null;
    amount = '';
  }
</script>

<div class={['hp', { stacks: mock !== 'today' }]}>
  <span class="label">{d.hitPoints}</span>
  <p class="now">
    {#if combatant.maxHp === null}
      {#if !down}<b class="none">{d.noHitPoints}</b>{/if}
    {:else}
      <span class="sr">{fill(d.hpOf, { hp: combatant.hp ?? '–', max: combatant.maxHp })}</span>
      <b aria-hidden="true">{combatant.hp ?? '–'}</b><small aria-hidden="true" class={{ up: top > normal }}>
        {' / '}{combatant.maxHp}
      </small>
      {#if temp > 0}<span class="temp">{fill(t.tempHp, { count: temp })}</span>{/if}
    {/if}
    {#if down}<em>{d.slain}</em>{/if}
  </p>
  {#if combatant.maxHp !== null}
    <div class="bar" aria-hidden="true">
      {#if top > normal}<em style:left={part(normal)}></em>{/if}
      <span style:width={part(Math.min(combatant.hp ?? 0, normal))}></span>
      {#if top > normal && (combatant.hp ?? 0) > normal}
        <u style:left={part(normal)} style:width={part((combatant.hp ?? 0) - normal)}></u>
      {/if}
      {#if top < normal}<s style:width={part(normal - top)}></s>{/if}
    </div>
    {#if top !== normal}
      <div class={['changed', { up: top > normal }]}>
        <span>
          {fill(top > normal ? t.hpMaxRaised : t.hpMaxLowered, { count: Math.abs(top - normal) })}{' '}<small>
            · {fill(t.hpMaxNormal, { max: normal })}
          </small>
        </span>
        <button type="button" class="flush" onclick={onnormalmax}>{top > normal ? t.hpMaxEnd : t.hpMaxRestore}</button>
      </div>
    {/if}
  {/if}
  {#if combatant.maxHp === null}
    <div class="buttons">
      <button type="button" onclick={() => onfallen(!down)}>{down ? d.notSlain : d.markSlain}</button>
    </div>
  {:else if mode && mock !== 'b'}
    <!-- svelte-ignore a11y_autofocus -->
    <form class="amount" onsubmit={apply}>
      <label>
        <span>{mode === 'heal' ? d.heal : mode === 'temp' ? t.tempHpButton : d.damage}</span>
        <input bind:value={amount} inputmode="numeric" enterkeyhint="done" aria-label={d.amount} autofocus />
      </label>
      <button type="submit" class="primary">{d.apply}</button>
      <button type="button" onclick={close}>{d.cancel}</button>
      {#if mock !== 'today' && mode !== 'temp'}
        <div class="too">
          <Switch label={mode === 'heal' ? t.raisesMax : t.lowersMax} on={max} onchange={(on) => (max = on)} />
        </div>
      {:else if mode === 'temp' && temp > 0}
        <p class="too">{fill(REPLACES[t.cancel === 'Cancel' ? 'en' : 'de'], { count: temp })}</p>
      {/if}
    </form>
  {:else}
    <div class="buttons">
      <button type="button" class="hurt" onclick={() => start('damage')}>{d.damage}</button>
      <button type="button" class="heal" onclick={() => start('heal')}>{d.heal}</button>
      {#if mock !== 'today'}
        <button type="button" class="temp-hp" onclick={() => start('temp')}>{t.tempHpButton}</button>
      {/if}
    </div>
  {/if}
</div>

{#if mode && mock === 'b'}
  <NumberPad
    title={mode === 'damage' ? t.damageTitle : mode === 'heal' ? t.healTitle : t.tempTitle}
    hint={mode === 'temp' ? t.tempHint : ''}
    applyLabel={mode === 'damage' ? t.damageTitle : mode === 'heal' ? t.heal : t.apply}
    danger={mode === 'damage'}
    onapply={take}
    onclose={close}
    {t}
  >
    {#if mode !== 'temp'}
      <label class="lowers">
        <input type="checkbox" bind:checked={max} />
        <span>
          {mode === 'heal' ? t.raisesMax : t.lowersMax}
          <small>{mode === 'heal' ? t.raisesMaxHint : t.lowersMaxHint}</small>
        </span>
      </label>
    {/if}
  </NumberPad>
{/if}

<style>
  .hp {
    display: grid;
    /* The number keeps its room: on a narrow phone the button's text wraps instead of lying over it. */
    grid-template-columns: minmax(min-content, 1fr) auto;
    grid-template-areas: 'label buttons' 'now buttons' 'bar bar' 'changed changed';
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

  .bar {
    position: relative;
  }

  .bar em,
  .bar u,
  .bar s {
    position: absolute;
    inset: 0 0 0 auto;
    border-left: 2px solid var(--surface);
  }

  .bar em {
    background: color-mix(in srgb, var(--temp) 28%, transparent);
  }

  .bar u {
    inset: 0 auto;
    background: var(--temp);
  }

  .bar s {
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--ink-muted) 55%, transparent) 0 3px,
      transparent 3px 6px
    );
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

  .now small.up {
    color: var(--temp);
  }

  .changed {
    grid-area: changed;
    margin-bottom: -0.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    color: var(--hp);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .changed.up {
    color: var(--temp);
  }

  .changed small {
    color: var(--ink-muted);
    font-size: inherit;
    font-weight: 500;
    white-space: nowrap;
  }

  .too {
    flex-basis: 100%;
    margin: 0;
    color: var(--ink);
    font-size: 0.875rem;
    text-align: right;
  }

  div.too {
    display: flex;
    justify-content: flex-end;
  }

  .lowers {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: var(--tap);
    margin-top: 0.5rem;
    padding: 0.25rem 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    font-weight: 600;
  }

  .lowers small {
    display: block;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .lowers input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    min-height: 0;
    margin: 0;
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

  /* A narrow block: three buttons don't fit beside the number, so they share a row under the bar. */
  @container block (max-width: 32rem) {
    .stacks {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'label' 'now' 'bar' 'changed' 'buttons';
    }

    .stacks .buttons,
    .stacks .amount {
      flex-wrap: nowrap;
      margin-top: 0.5rem;
    }

    .stacks .amount {
      flex-wrap: wrap;
      justify-content: flex-start;
    }

    .stacks .buttons button {
      flex: 1 1 auto;
      white-space: nowrap;
    }

    .stacks input {
      width: 4.5rem;
    }

    .stacks .amount button {
      padding: 0 0.75rem;
    }

    div.too {
      justify-content: flex-start;
    }

    p.too {
      text-align: left;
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
</style>
