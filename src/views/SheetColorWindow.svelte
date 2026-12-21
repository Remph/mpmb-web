<!--
  The open character's sheet colour, picked through MPMB's own "Set Color Theme" (look.ts), so it is saved and
  synced with the character. Each tap acts at once, like the Look window.
-->
<script lang="ts">
  import type { Texts } from '../i18n.ts';
  import { COLOR_THEME_BOOKMARK, colorThemeAnswer, SHEET_COLOR_CHOICES, sheetColorChoice } from '../look.ts';
  import type { SheetColorChoice } from '../look.ts';
  import { look } from '../look.svelte.ts';
  import Modal from '../popups/Modal.svelte';
  import { readOnly, type Session } from '../session.svelte.ts';
  import { sheetColorName } from './sheet-color-names.ts';

  interface Props {
    session: Session;
    onclose: () => void;
    t: Texts;
  }

  let { session, onclose, t }: Props = $props();

  const open = $derived(session.current);
  const saved = $derived(sheetColorChoice(open?.fields['Color.Theme']?.value));
  /**
   * The colour last tapped, until MPMB has set it: the sheet's field only changes once the engine is done, and
   * the button should show the pick at once. A second tap in the meantime queues after the first, so the last
   * tap wins on the sheet as here.
   */
  let tapped: SheetColorChoice | null = $state(null);
  /**
   * Counts the taps, so only the last one's end lets the field show again: with teal, red, teal tapped quickly,
   * the first teal's end must not count as the last teal's, or the buttons flick to red while the rest runs.
   */
  let taps = 0;
  const shown = $derived(tapped ?? saved);
  const locked = $derived(!open || readOnly(open.status));

  function choose(color: SheetColorChoice) {
    if (color === shown) return;
    tapped = color;
    const tap = ++taps;
    void session.pickBookmark(COLOR_THEME_BOOKMARK, colorThemeAnswer(color)).finally(() => {
      if (tap === taps) tapped = null;
    });
  }
</script>

<Modal title={t.sheetColorTitle} onescape={onclose} closeLabel={t.close} wide>
  <p class="line">{t.sheetColorLine}</p>
  <div class="colors" role="group" aria-label={t.sheetColorTitle}>
    {#each SHEET_COLOR_CHOICES as color (color)}
      <button
        type="button"
        aria-pressed={shown === color}
        disabled={locked}
        style:--dot={`var(--sheet-${color})`}
        onclick={() => choose(color)}
      >
        <span class="dot" aria-hidden="true"></span>{sheetColorName(t, color)}
      </button>
    {/each}
  </div>
  {#if !look.current.sheetColors}
    <p class="line off">{t.sheetColorOff}</p>
  {/if}

  {#snippet actions()}
    <button type="button" class="primary" onclick={onclose}>{t.done}</button>
  {/snippet}
</Modal>

<style>
  .line {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .off {
    margin: 0.75rem 0 0;
  }

  .colors {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 10.5rem), 1fr));
    gap: 0.5rem;
  }

  .colors button {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 52px;
    padding: 0 0.875rem;
    border-radius: 0.75rem;
    text-align: left;
    font-weight: 600;
  }

  /* The colour in force: a heavier border and the accent, so it doesn't rely on the dot's colour alone. */
  .colors button[aria-pressed='true'] {
    border: 2px solid var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .dot {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    background: var(--dot);
  }
</style>
