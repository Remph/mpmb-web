<!--
  The gold at the top of the Lager's panel: the sum in the Inventory tab's gold coin, and a note beside it.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import type { Attachment } from 'svelte/attachments';
  import { savesTyped } from '../../typed.svelte.ts';
  import { goldText, LAGER_LIMITS, parseGold, type Lager, type Op } from '../../lager/lager.ts';

  interface Props {
    /** The list as it is now; a change sent shows in it at once, before the service answers. */
    lager: Lager;
    readonly: boolean;
    send: (ops: Op[]) => void;
    t: Texts;
  }

  let { lager, readonly, send, t }: Props = $props();

  /**
   * The gold box holds text it can't read: it stays there with a hint instead of quietly going back. Kept as the gold
   * it was typed over: once the gold changes (someone else's change), the box shows the new sum and the hint goes.
   */
  let goldBadAt = $state<number | null>(null);
  const goldBad = $derived(goldBadAt !== null && goldBadAt === lager.copper);

  /**
   * The gold box, on Enter and when it loses focus: "+50" or "−20" changes the gold by that amount; a new total goes
   * as the difference to what the box showed, so a change by someone else meanwhile isn't undone. Not on `change`:
   * Firefox fires no change when the text is the same as at the last one, so a second "+50" in a row did nothing.
   * Safe to run twice (Enter, then the blur): afterwards the box holds the new total, which changes nothing.
   */
  function goldChanged(input: HTMLInputElement): void {
    goldTyped = false;
    const entry = parseGold(input.value);
    goldBadAt = entry === null && input.value.trim() !== '' ? lager.copper : null;
    if (goldBadAt !== null) return;
    const by = entry === null ? 0 : 'by' in entry ? entry.by : entry.to - lager.copper;
    if (by) send([{ op: 'gold', by }]);
    // The new total at once ("+50" becomes the sum): the store shows a change before the service answers.
    input.value = goldText(lager.copper, t.locale);
  }

  /** Something is typed in the gold box that hasn't been looked at yet. */
  let goldTyped = false;

  /**
   * The gold box taken off the page with the cursor still in it (Escape, the browser's Back) counts as left, once.
   * Only Chrome says `blur` then, in the middle of the page's update: it waits a microtask, as in src/typed.svelte.ts,
   * and finds the box gone.
   */
  const goldLeft: Attachment<HTMLInputElement> = (input) => {
    let gone = false;
    const onBlur = () =>
      queueMicrotask(() => {
        if (!gone) goldChanged(input);
      });
    input.addEventListener('blur', onBlur);
    return () => {
      gone = true;
      input.removeEventListener('blur', onBlur);
      if (goldTyped) goldChanged(input);
    };
  };

  function saveNote(text: string): void {
    const note = text.trim();
    if (note !== lager.goldNote) send([{ op: 'goldNote', note }]);
  }
</script>

<div class="gold">
  <label class="coin">
    <input
      type="text"
      inputmode="decimal"
      value={goldText(lager.copper, t.locale)}
      disabled={readonly}
      aria-invalid={goldBad}
      aria-describedby={goldBad ? 'lager-gold-bad' : undefined}
      oninput={() => {
        goldTyped = true;
        goldBadAt = null;
      }}
      onkeydown={(event) => {
        if (event.key === 'Enter') goldChanged(event.currentTarget);
      }}
      {@attach goldLeft}
    />
    <span>{t.lagerGold}</span>
  </label>
  <label class="gold-note">
    <span class="sr-only">{t.lagerGoldNote}</span>
    <input
      type="text"
      placeholder={t.lagerGoldNote}
      maxlength={LAGER_LIMITS.goldNote}
      disabled={readonly}
      {@attach savesTyped(() => lager.goldNote, saveNote)}
    />
  </label>
  {#if goldBad}<p class="gold-bad" id="lager-gold-bad" role="alert">{t.lagerGoldBad}</p>{/if}
</div>

<style>
  /* The gold as the Inventory tab's gold coin, with its note beside it. */
  .gold {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin-bottom: 0.75rem;
  }

  .coin {
    display: grid;
    justify-items: center;
    flex: 0 1 12rem;
    padding: 0.375rem 0.5rem;
    border: 2px solid var(--gp);
    border-radius: 0.625rem;
    background: var(--gp-soft);
  }

  .coin input {
    width: 100%;
    min-height: var(--tap);
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1.375rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .coin span {
    color: var(--gp);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .gold-note {
    flex: 1 1 10rem;
  }

  input[type='text'] {
    width: 100%;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  /* Repeats the size and weight: `input[type='text']` above is as specific as `.coin input` and comes later. */
  .coin input[type='text'] {
    border: 0;
    background: transparent;
    font-size: 1.375rem;
    font-weight: 800;
  }

  .gold-bad {
    flex: 1 1 100%;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
