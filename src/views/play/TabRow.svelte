<!--
  The play view's row of tabs over its middle column, for the character, a companion's page and a Wild Shape form. The
  page they switch is the element with the id "tab-panel" below it. `end` stands at the row's right end (the way back to
  a folded top bar).
-->
<script lang="ts" generics="K extends string">
  import type { Snippet } from 'svelte';
  import { tabInk } from '../tab-ink.ts';

  interface Props {
    tabs: readonly (readonly [key: K, label: string])[];
    shown: K;
    onpick: (key: K) => void;
    end?: Snippet;
  }

  let { tabs, shown, onpick, end }: Props = $props();
</script>

<div class="tabrow">
  <div class="tabs" role="tablist" {@attach tabInk({ inset: 0.5 })}>
    {#each tabs as [key, label] (key)}
      <button
        type="button"
        role="tab"
        id={`tab-${key}`}
        aria-selected={shown === key}
        aria-controls="tab-panel"
        onclick={() => onpick(key)}
      >
        {label}
      </button>
    {/each}
  </div>
  {@render end?.()}
</div>

<style>
  /* The tabs, and at their end the way back to a folded top bar. */
  .tabrow {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    border-bottom: 1px solid var(--line);
  }

  .tabs {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-self: stretch;
    gap: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .tabs button {
    position: relative;
    flex: none;
    /* No visible edge: the tab's text may come close to the button's side. */
    border: 0 solid transparent;
    border-radius: 0.5rem 0.5rem 0 0;
    background: none;
    color: var(--ink-muted);
    font-weight: 700;
  }

  .tabs button[aria-selected='true'] {
    color: var(--accent);
  }

  /*
   * Seven tabs (with Spells) in the middle column of a 768 px iPad (444 px), six in the three-column
   * layout of a 1180 px iPad (464 px): less padding and a slightly smaller size keep the last one whole,
   * also in German (measured: about 425 px). The column's width decides, so a container query (CharacterView's
   * .middle is the container).
   */
  @container (max-width: 560px) {
    .tabs {
      gap: 0;
    }

    .tabs button {
      padding: 0 0.25rem;
      font-size: 0.9375rem;
    }
  }

  /* With the folded bar's pill at the row's end, the tabs go compact a little earlier (at 1280 px the pill
   * pushed "Notes" out of sight). */
  @container (max-width: 720px) {
    .tabrow:has(:global(.unfold)) .tabs {
      gap: 0;
    }

    .tabrow:has(:global(.unfold)) .tabs button {
      padding: 0 0.25rem;
      font-size: 0.9375rem;
    }
  }

  /* Motion: tab-ink.ts slides its own line under the lit tab; this one stays for reduced motion. */
  .tabs {
    position: relative;
  }

  .tabs:global(.inked) button[aria-selected='true']::after {
    display: none;
  }

  .tabs button[aria-selected='true']::after {
    content: '';
    position: absolute;
    right: 0.5rem;
    bottom: 0;
    left: 0.5rem;
    height: 3px;
    border-radius: 2px;
    background: var(--accent);
  }
</style>
