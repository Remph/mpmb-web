<!--
  Asks for a number: big keys for the touch laptops and the iPad, and the keyboard works too (type,
  Enter applies). Used for damage, healing and temporary hit points.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';

  interface Props {
    title: string;
    hint?: string;
    /** The apply button's text: "Take damage". */
    applyLabel: string;
    /** Red for damage, accent otherwise. */
    danger?: boolean;
    /** Taken off the typed number: the window shows "15 − 4 = 11" and hands on the 11. */
    less?: number;
    /** How long a number can get: 4 digits for hit points, more for experience points. */
    maxDigits?: number;
    onapply: (amount: number) => void;
    onclose: () => void;
    /** Shown under the keys: the damage window's "Lowers max HP too". */
    children?: Snippet;
    /** Shown above the number: on phones, the Heal window's Heal / Temp HP switch. */
    top?: Snippet;
    t: Texts;
  }

  let {
    title,
    hint = '',
    applyLabel,
    danger = false,
    less = 0,
    maxDigits = 4,
    onapply,
    onclose,
    children,
    top,
    t,
  }: Props = $props();
  let digits = $state('');
  const amount = $derived(digits === '' ? 0 : Number(digits));
  const result = $derived(Math.max(0, amount - less));
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  function press(key: string) {
    if (digits.length < maxDigits) digits = digits === '0' ? key : digits + key;
  }

  function apply() {
    if (amount > 0 || digits === '0') onapply(result);
  }

  /**
   * Whether the player went to a button with Tab. Until then the focus sits on the first key (the window's own doing)
   * or on the one last tapped, and Enter after a typed number applies it; on a button they went to, Enter is that
   * button's: on Cancel it once took the damage.
   */
  let tabbed = false;

  function keydown(event: KeyboardEvent) {
    // Ctrl+1 is the browser's (its first tab), not a digit.
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Tab') tabbed = true;
    if (event.key === 'Enter' && tabbed && event.target instanceof HTMLButtonElement) return;
    if (/^\d$/.test(event.key)) press(event.key);
    else if (event.key === 'Backspace') digits = digits.slice(0, -1);
    else if (event.key === 'Enter') apply();
    else return;
    event.preventDefault();
  }
</script>

<svelte:window onkeydown={keydown} onpointerdown={() => (tabbed = false)} />

<Modal {title} onescape={onclose} closeLabel={t.close}>
  {@render top?.()}
  {#if hint}<p class="hint">{hint}</p>{/if}
  <output class={['display', { danger }]} aria-label={t.amount}>
    {#if less && digits}<small>{digits} − {less} =</small> {result}{:else}{digits || '0'}{/if}
  </output>
  <div class="keys">
    {#each KEYS as key (key)}
      <button type="button" class="boxed" onclick={() => press(key)}>{key}</button>
    {/each}
    <span></span>
    <button type="button" class="boxed" onclick={() => press('0')}>0</button>
    <button type="button" class="boxed" aria-label={t.clearDigit} onclick={() => (digits = digits.slice(0, -1))}>
      ⌫
    </button>
  </div>
  {@render children?.()}
  {#snippet actions()}
    <button type="button" onclick={onclose}>{t.cancel}</button>
    <button type="button" class={danger ? 'hurt' : 'primary'} disabled={digits === ''} onclick={apply}>
      {applyLabel}
    </button>
  {/snippet}
</Modal>

<style>
  .hint {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .display {
    display: block;
    padding: 0.25rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--paper);
    font-size: 2.5rem;
    font-weight: 800;
    text-align: right;
  }

  .display small {
    color: var(--ink-muted);
    font-size: 1.25rem;
    font-weight: 600;
  }

  .display.danger {
    color: var(--hp);
  }

  .keys {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.375rem;
    margin-top: 0.5rem;
  }

  .keys button {
    min-height: 52px;
    font-size: 1.375rem;
    font-weight: 700;
  }
</style>
