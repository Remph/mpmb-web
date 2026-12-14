<!--
  MOCK (feat descriptions in the picker, parked item 18): three ways to read a feat before taking it.
  `variant`: 'a' list + text (tap shows, "Take" adds), 'b' a chevron per row opens the text under it,
  'c' MPMB's short text in every row.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import RichText from '../play/RichText.svelte';
  import type { PickOption } from './pick.ts';

  interface FeatOption extends PickOption {
    full: string;
    short: string;
  }

  interface Props {
    title: string;
    options: FeatOption[];
    variant: 'a' | 'b' | 'c';
    onpick: (value: string) => void;
    onclose: () => void;
    t: Texts;
  }

  let { title, options, variant, onpick, onclose, t }: Props = $props();
  const SEARCH_FROM = 9;
  let query = $state('');
  let opened = $state<string[]>([]);
  let shown = $state('');
  const shownOptions = $derived(
    options.filter((o) => `${o.label} ${o.line ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const shownFeat = $derived(options.filter((o) => o.value === shown)[0]);
  const toggle = (v: string) => (opened = opened.includes(v) ? opened.filter((o) => o !== v) : [...opened, v]);
</script>

<Modal {title} onescape={onclose} closeLabel={t.close} wide>
  {#if variant === 'a'}
    <div class="split" class:reading={shownFeat}>
      <div class="list">
        {#if options.length >= SEARCH_FROM}
          <input class="search" type="search" bind:value={query} placeholder={t.buildSearch} aria-label={t.buildSearch} />
        {/if}
        <ul>
          {#each shownOptions as option (option.value)}
            <li>
              <button
                type="button"
                class="row"
                class:on={option.value === shown}
                aria-pressed={option.value === shown}
                onclick={() => (shown = option.value)}
              >
                <span class="text">
                  <b>{option.label}</b>
                  {#if option.line}<small>{option.line}</small>{/if}
                </span>
                {#if option.source}<span class="source">{option.source}</span>{/if}
              </button>
            </li>
          {/each}
        </ul>
      </div>
      <div class="detail">
        {#if shownFeat}
          <button type="button" class="quiet back" onclick={() => (shown = '')}>‹ {t.buildAddFeat.replace(/^\+\s*/, '')}</button>
          <h3>{shownFeat.label}</h3>
          <p class="meta">{[shownFeat.line, shownFeat.source].filter(Boolean).join(' · ')}</p>
          <div class="rule" lang="en"><RichText text={shownFeat.full || shownFeat.short} /></div>
          <button type="button" class="primary take" onclick={() => onpick(shownFeat.value)}
            >{fill(t.buildTake, { name: shownFeat.label })}</button
          >
        {:else}
          <p class="hint">Tap a feat to read it here.</p>
        {/if}
      </div>
    </div>
  {:else}
    {#if options.length >= SEARCH_FROM}
      <input class="search" type="search" bind:value={query} placeholder={t.buildSearch} aria-label={t.buildSearch} />
    {/if}
    <ul>
      {#each shownOptions as option (option.value)}
        {@const open = opened.includes(option.value)}
        <li class="flex">
          <button type="button" class="row" onclick={() => onpick(option.value)}>
            <span class="text">
              <b>{option.label}</b>
              {#if option.line}<small>{option.line}</small>{/if}
              {#if variant === 'c' && option.short}<span class="short" lang="en">{option.short}</span>{/if}
            </span>
            {#if option.source}<span class="source">{option.source}</span>{/if}
          </button>
          {#if variant === 'b' && (option.full || option.short)}
            <button
              type="button"
              class="more"
              aria-expanded={open}
              aria-label={fill(t.buildOptionText, { name: option.label })}
              onclick={() => toggle(option.value)}><span class="chevron" aria-hidden="true"></span></button
            >
            {#if open}
              <div class="full" lang="en"><RichText text={option.full || option.short} /></div>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</Modal>

<style>
  .search {
    width: 100%;
    min-height: 44px;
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

  li.flex {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .row {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    min-height: 56px;
    padding: 0.375rem 0.75rem;
    border-radius: 0.625rem;
    text-align: left;
  }

  .split .row {
    width: 100%;
  }

  .row.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  small,
  .source,
  .hint,
  .meta {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .source {
    flex: none;
  }

  .short {
    display: -webkit-box;
    margin-top: 0.25rem;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    font-size: 0.9375rem;
    line-height: 1.35;
  }

  .more {
    display: grid;
    flex: none;
    place-items: center;
    width: 44px;
    padding: 0;
  }

  .more[aria-expanded='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }

  .chevron {
    width: 0.625rem;
    height: 0.625rem;
    margin-top: -0.3125rem;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    transform: rotate(45deg);
  }

  .more[aria-expanded='true'] .chevron {
    margin-top: 0.3125rem;
    transform: rotate(-135deg);
  }

  .full {
    flex-basis: 100%;
    padding: 0.625rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--paper);
    font-size: 0.9375rem;
    line-height: 1.4;
  }

  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    gap: 1rem;
    align-items: start;
  }

  .detail {
    position: sticky;
    top: 0;
    padding: 0.75rem 1rem 1rem;
    border-radius: 0.625rem;
    background: var(--paper);
  }

  .detail h3 {
    margin: 0;
    font-size: 1.25rem;
  }

  .meta {
    margin: 0.125rem 0 0.75rem;
  }

  .rule {
    font-size: 0.9375rem;
    line-height: 1.4;
  }

  .take {
    width: 100%;
    margin-top: 1rem;
  }

  .back {
    display: none;
  }

  @media (max-width: 699px) {
    .split {
      grid-template-columns: minmax(0, 1fr);
    }

    .split:not(.reading) .detail,
    .split.reading .list {
      display: none;
    }

    .back {
      display: block;
      margin: -0.25rem 0 0.5rem -0.5rem;
      color: var(--accent);
    }

    .detail {
      position: static;
    }
  }
</style>
