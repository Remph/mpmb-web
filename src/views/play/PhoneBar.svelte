<!--
  Phones: the character's places in a bar at the bottom, in reach of the thumb, and the window behind its "More" with the
  rests and the rarer places.
-->
<script module lang="ts">
  /** The places of the play view: tabs on a laptop, this bar and "More" on a phone. */
  export type Place = 'combat' | 'spells' | 'checks' | 'inventory' | 'features' | 'profile' | 'notes';
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import type { Texts } from '../../i18n.ts';
  import { LINE_ICONS } from '../../line-icons.ts';
  import SHEET_ICONS from '../../play/sheet-icons.json' with { type: 'json' };
  import Modal from '../../popups/Modal.svelte';

  interface Props {
    /** Whether the bar is there. A phone turned to a laptop's width loses it, but keeps the window that is open. */
    bar: boolean;
    places: readonly (readonly [key: Place, label: string])[];
    shown: Place;
    onpick: (key: Place) => void;
    disabled: boolean;
    /** Missing before a class is chosen: nothing to rest from yet. */
    onrest?: (kind: 'short' | 'long') => void;
    /** Missing without anything that comes back at dawn. */
    ondawn?: () => void;
    t: Texts;
  }

  let { bar, places, shown, onpick, disabled, onrest, ondawn, t }: Props = $props();

  /** The places behind More. */
  const BEHIND: readonly Place[] = ['features', 'profile', 'notes'];
  /** Whether a place is in the bar itself: those have an icon. */
  const onBar = (key: Place): key is Exclude<Place, 'features' | 'profile' | 'notes'> => !BEHIND.includes(key);
  const inBar = $derived(places.flatMap(([key, label]) => (onBar(key) ? [{ key, label }] : [])));

  let moreOpen = $state(false);
  let moreButton: HTMLButtonElement | undefined = $state();
  /** Closed without picking a place: back to the More button, like the other windows. */
  async function closeMore() {
    moreOpen = false;
    await tick();
    moreButton?.focus();
  }
  function pick(key: Place) {
    onpick(key);
    moreOpen = false;
  }
  function rest(kind: 'short' | 'long') {
    moreOpen = false;
    onrest?.(kind);
  }
  function dawn() {
    moreOpen = false;
    ondawn?.();
  }
</script>

{#if bar}
  <nav class="tabbar" aria-label={t.phonePlaces}>
    {#each inBar as { key, label } (key)}
      <button
        type="button"
        class={['boxed', { lit: !moreOpen && shown === key }]}
        aria-current={shown === key ? 'page' : undefined}
        onclick={() => pick(key)}
      >
        <svg viewBox="0 0 512 512" aria-hidden="true"><path d={SHEET_ICONS[key]} /></svg>{label}
      </button>
    {/each}
    <button
      type="button"
      class={['boxed', { lit: moreOpen || BEHIND.includes(shown) }]}
      aria-haspopup="dialog"
      aria-current={BEHIND.includes(shown) ? 'page' : undefined}
      bind:this={moreButton}
      onclick={() => (moreOpen = true)}
    >
      <svg class="dots" viewBox="0 0 24 24" aria-hidden="true">
        <path d={LINE_ICONS.more} />
      </svg>{t.more}
    </button>
  </nav>
{/if}

{#if moreOpen}
  <Modal title={t.more} onescape={() => void closeMore()} closeLabel={t.close} aboveTabBar>
    {#if onrest || ondawn}
      <div class="rests">
        {#if onrest}
          <button type="button" {disabled} onclick={() => rest('short')}>{t.shortRest}</button>
          <button type="button" {disabled} onclick={() => rest('long')}>{t.longRest}</button>
        {/if}
        {#if ondawn}
          <button type="button" {disabled} onclick={dawn}>{t.dawn}</button>
        {/if}
      </div>
    {/if}
    <div class="places">
      {#each places.filter(([key]) => BEHIND.includes(key)) as [key, label] (key)}
        <button type="button" class="boxed" aria-current={shown === key ? 'page' : undefined} onclick={() => pick(key)}>
          {label}<span aria-hidden="true">›</span>
        </button>
      {/each}
    </div>
  </Modal>
{/if}

<style>
  .tabbar {
    position: fixed;
    z-index: 6;
    right: 0;
    bottom: 0;
    left: 0;
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    border-top: 1px solid var(--line);
    background: var(--surface);
  }

  .tabbar button {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.125rem;
    /* The More sheet sits on top of the bar: Modal.svelte adds the border and the home bar to this. */
    min-height: var(--tab-bar-height);
    padding: 0 0.125rem;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    /* German "Inventar" and English "Inventory" fit 72 px; a longer word would get cut, not wrapped. */
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tabbar svg {
    width: 26px;
    height: 26px;
    fill: currentColor;
  }

  /* Feather's dots are small circles with a line around them. */
  .tabbar .dots {
    stroke: currentColor;
    stroke-width: 2;
  }

  /* Lit: the place shown, or More while its sheet is open (it sits on the bar). aria-current stays the place. */
  .tabbar button.lit {
    color: var(--accent);
  }

  .tabbar button.lit::before {
    content: '';
    position: absolute;
    top: 0;
    right: 22%;
    left: 22%;
    height: 3px;
    border-radius: 0 0 3px 3px;
    background: var(--accent);
  }

  /* Motion: the bar over the lit place grows from its middle, once the player has switched places (CharacterView). */
  @media (prefers-reduced-motion: no-preference) {
    :global(.tab-moved) .tabbar button.lit::before {
      animation: tab-lit 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @keyframes tab-lit {
      from {
        scale: 0 1;
      }
    }
  }

  /*
   * More: the rests side by side, then the three places as rows. The rests share a row while they fit; German
   * "Morgengrauen" needs about 7.5 rem, so below that the third button takes a row of its own at full width.
   * `max-content` keeps the longest word whole: with a basis alone, three buttons still shared a row at 408-420 px
   * (Android's 412) and clipped "Morgengrauen".
   */
  .rests {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .rests button {
    flex: 1 1 7.5rem;
    min-width: max-content;
    min-height: 3.25rem;
  }

  .places {
    display: grid;
  }

  .places button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 3.25rem;
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 0;
    background: none;
    font-weight: 700;
    text-align: left;
  }

  .places button:first-child {
    border-top: 0;
  }

  .places button[aria-current='page'] {
    color: var(--accent);
  }

  .places span {
    color: var(--ink-muted);
    font-size: 1.25rem;
  }
</style>
