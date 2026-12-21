<!--
  The feats step's "Add a feat" window (parked item 18, Nick picked mock A on 2026-12-14): read a feat before
  taking it. As in the species and background steps, a tap in the list only shows the feat's rule text; the one
  main action "Take Grappler" adds it. Wide, the text sits beside the list; on a phone it takes the list's
  place, with a way back.
-->
<script lang="ts">
  import { below, BREAKPOINTS } from '../../breakpoints.ts';
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import RichText from '../play/RichText.svelte';
  import type { FeatOption } from './pick.ts';

  interface Props {
    title: string;
    options: FeatOption[];
    disabled: boolean;
    ontake: (value: string) => void;
    onclose: () => void;
    t: Texts;
  }

  let { title, options, disabled, ontake, onclose, t }: Props = $props();
  /** From this many entries a search field helps more than it costs (as in PickList). */
  const SEARCH_FROM = 9;
  /** Below this the window is a bottom sheet with room for one column: the text replaces the list. */
  const ONE_COLUMN = below(BREAKPOINTS.phone);
  let query = $state('');
  let shown = $state('');
  let detail: HTMLElement | undefined = $state();
  let heading: HTMLElement | undefined = $state();
  let list: HTMLElement | undefined = $state();
  const shownOptions = $derived(
    options.filter((o) => `${o.label} ${o.line ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const feat = $derived(options.filter((o) => o.value === shown)[0]);

  async function show(value: string) {
    shown = value;
    await tick();
    // A new feat starts at the top of its text, not where the last one was scrolled to.
    if (detail) detail.scrollTop = 0;
    // On a phone the list is gone now: take focus (and the reader) to the feat's name.
    if (matchMedia(ONE_COLUMN).matches) heading?.focus();
  }

  async function back() {
    const was = shown;
    shown = '';
    await tick();
    // Back where the player was in the list.
    list?.querySelector<HTMLElement>(`[data-value="${CSS.escape(was)}"]`)?.focus();
  }
</script>

<Modal {title} onescape={onclose} closeLabel={t.close} wide>
  <div class="split" class:reading={feat}>
    <div class="list" bind:this={list}>
      {#if options.length >= SEARCH_FROM}
        <input class="search" type="search" bind:value={query} placeholder={t.buildSearch} aria-label={t.buildSearch} />
      {/if}
      <ul>
        {#each shownOptions as option (option.value)}
          <li>
            <button
              type="button"
              data-value={option.value}
              class:on={option.value === shown}
              aria-pressed={option.value === shown}
              onclick={() => show(option.value)}
            >
              <span class="text">
                <b>{option.label}</b>
                {#if option.line}<small>{option.line}</small>{/if}
              </span>
              {#if option.source}<span class="source">{option.source}</span>{/if}
            </button>
          </li>
        {:else}
          <li class="none">{t.buildNothingFound}</li>
        {/each}
      </ul>
    </div>
    <div class="detail" bind:this={detail}>
      {#if feat}
        <!-- Svelte trims the space inside the span: it stands on its own. -->
        <button type="button" class="quiet back" onclick={back}>
          <span aria-hidden="true">‹</span>{' '}{t.buildFeatBack}
        </button>
        <h3 tabindex="-1" bind:this={heading}>{feat.label}</h3>
        <p class="meta">{[feat.line, feat.source].filter(Boolean).join(' · ')}</p>
        {#if feat.text}
          <div class="rule" lang="en"><RichText text={feat.text} /></div>
          {#if !t.locale.startsWith('en')}<p class="note">{t.buildEnglishNote}</p>{/if}
        {:else}
          <p class="note">{t.buildFeatNoText}</p>
        {/if}
        <button type="button" class="primary take" {disabled} onclick={() => ontake(feat.value)}>
          {fill(t.buildTake, { name: feat.label })}
        </button>
      {:else}
        <p class="hint">{t.buildFeatReadHint}</p>
      {/if}
    </div>
  </div>
</Modal>

<style>
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    gap: 1rem;
    align-items: start;
  }

  .search {
    width: 100%;
    min-height: var(--tap);
    margin-bottom: 0.5rem;
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
  }

  ul {
    display: grid;
    gap: 0.375rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li button {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    min-height: 56px;
    padding: 0.375rem 0.75rem;
    border-radius: 0.625rem;
    text-align: left;
  }

  li button.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  b {
    font-weight: 700;
  }

  small,
  .source,
  .none,
  .hint,
  .meta,
  .note {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .source {
    flex: none;
  }

  /* Beside the list it stays in view while the list scrolls; a long rule scrolls inside it. */
  .detail {
    position: sticky;
    top: 0;
    max-height: calc(100svh - 8rem);
    overflow-y: auto;
    padding: 0.75rem 1rem 1rem;
    border-radius: 0.625rem;
    background: var(--paper);
  }

  h3 {
    margin: 0;
    font-size: 1.25rem;
    line-height: 1.25;
  }

  h3:focus {
    outline: none;
  }

  .meta {
    margin: 0.125rem 0 0.75rem;
  }

  .rule {
    font-size: 0.9375rem;
    line-height: 1.4;
  }

  .hint,
  .note {
    margin: 0.5rem 0 0;
  }

  .take {
    width: 100%;
    margin-top: 1rem;
  }

  .back {
    display: none;
  }

  /* The bottom sheet on a phone: one column, the text in the list's place. */
  @media (max-width: 699px) {
    .split {
      grid-template-columns: minmax(0, 1fr);
    }

    .split:not(.reading) .detail,
    .split.reading .list {
      display: none;
    }

    .detail {
      position: static;
      max-height: none;
      overflow: visible;
    }

    .back {
      display: block;
      min-height: var(--tap);
      margin: -0.375rem 0 0.25rem -0.5rem;
      padding: 0 0.5rem;
      color: var(--accent);
    }
  }
</style>
