<!--
  The Lager's line at the end of the Inventory tab: what the group has in storage, and the button that opens the side
  panel. The numbers stay fresh while the tab is shown.
-->
<script module lang="ts">
  import { OnDemand } from '../../on-demand.svelte.ts';

  /** The panel, in a script of its own: most visits to the tab don't open it. */
  const panel = new OnDemand(() => import('./LagerPanel.svelte'));
</script>

<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import { goldText, placeCounts } from '../../lager/lager.ts';
  import { weakLine } from './when.ts';
  import type { MpmbMagicItems } from '../../lager/mpmb-item.ts';
  import type { LagerSheet } from '../../lager/take-store.ts';
  import { slow } from '../../slow.svelte.ts';
  import LoadFailed from '../LoadFailed.svelte';

  interface Props {
    store: LagerStore;
    /** MPMB's magic items, to fill in an item from. */
    mpmb: MpmbMagicItems;
    /** The open character's sheet, for Take and Store in the panel. */
    sheet?: LagerSheet;
    t: Texts;
  }

  let { store, mpmb, sheet, t }: Props = $props();
  let open = $state(false);
  let loading = $state(false);
  let failed = $state.raw<unknown>(null);
  const wait = slow(() => loading);

  async function show(): Promise<void> {
    failed = null;
    if (!panel.shown) {
      loading = true;
      try {
        await panel.load();
      } catch (err) {
        failed = err;
        return;
      } finally {
        loading = false;
      }
    }
    open = true;
  }

  $effect(() => store.watch());

  const lager = $derived(store.lager);
  const line = $derived.by(() => {
    if (!store.available) return t.lagerLineNoService;
    if (!store.on) return t.lagerLineOff;
    if (store.status === 'none') return t.lagerLineNone;
    if (store.status === 'outside') return t.lagerLineOutside;
    if (!lager?.groups.length) return t.lagerLineEmpty;
    return fill(t.lagerLine, { items: placeCounts(lager).lager, gold: goldText(lager.copper, t.locale) });
  });
</script>

<section class="lager" aria-labelledby="lager-title">
  <div>
    <h2 id="lager-title">{t.lagerTitle}</h2>
    <p>{line}</p>
    <!-- The panel may be closed while changes still wait. -->
    <p class="weak" role="status">{store.unsent ? weakLine(store, t) : wait.now ? t.lagerLoading : ''}</p>
    {#if failed}<LoadFailed err={failed} {t} />{/if}
  </div>
  <button
    type="button"
    disabled={!store.on || store.status === 'none' || store.status === 'outside'}
    onclick={() => void show()}
  >
    {t.lagerOpen}
  </button>
</section>

{#if open && panel.shown}
  <panel.shown {store} {mpmb} {sheet} onclose={() => (open = false)} {t} />
{/if}

<style>
  /* Like the tab's panels, with the button beside the line where there is room. */
  .lager {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 0.625rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  p {
    margin: 0.25rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .weak {
    color: var(--ink);
    font-weight: 600;
  }

  .weak:empty {
    margin: 0;
  }
</style>
