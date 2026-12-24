<!--
  What the last fights of an encounter left behind: loot that nobody had when they ended, to be read out, handed out or
  sent to the Lager afterwards. On the encounter's page, and on the Fight page while no fight runs. It stays until the
  game master clears it.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import type { Encounter } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { isFree } from '../../dm/loot.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { syncPlaceOf } from '../../dm/sync-campaign.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { typing } from '../../typed.svelte.ts';
  import { lootText } from './loot-text.ts';
  import LootPile from './LootPile.svelte';

  interface Props {
    encounter: Encounter;
    lager: LagerStore | null;
    offers: OfferStore | null;
    campaigns: CampaignList | null;
    /** The pile is gone, and the button in it that had the focus. */
    oncleared: () => void;
    d: DmTexts;
    t: Texts;
  }

  let { encounter, lager, offers, campaigns, oncleared, d, t }: Props = $props();

  const place = $derived(
    syncPlaceOf(encounter.campaignId, encounters.campaigns, dmSettings.current, campaigns?.list ?? null),
  );
  const campaign = $derived(encounters.campaigns.find((one) => one.id === encounter.campaignId));
  const party = $derived(campaign ? syncParty.names(campaign) : []);
  const free = $derived(encounter.left.filter((row) => isFree(row, offers)));
  const underway = $derived(encounter.left.some((row) => encounters.underway.includes(row.id)));
  let clearing = $state(false);
  let row: HTMLElement | undefined = $state();

  /** The button pressed goes away with its question: on to the one in its place. */
  async function ask(on: boolean) {
    clearing = on;
    await tick();
    row?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  function clear() {
    // On an iPad the tap leaves the cursor in a box of the encounter: saved after this, it would bring the pile back.
    typing.flush();
    void encounters.save({ ...encounter, left: [] });
    oncleared();
  }
</script>

<LootPile
  rows={encounter.left}
  name={encounter.name}
  campaignId={encounter.campaignId}
  {party}
  {place}
  {lager}
  {offers}
  {campaigns}
  line={fill(d.leftFrom, { name: encounter.name })}
  {d}
  {t}
>
  {#snippet foot()}
    <div class="foot" bind:this={row}>
      {#if clearing}
        <p role="alert">{fill(d.clearLootAsk, { items: free.map((row) => lootText(row, d)).join(', ') })}</p>
        <button type="button" class="danger" onclick={clear}>{d.clearLoot}</button>
        <button type="button" onclick={() => void ask(false)}>{d.keep}</button>
      {:else}
        <button
          type="button"
          class="quiet flush"
          disabled={underway}
          onclick={() => (free.length ? void ask(true) : clear())}
        >
          {d.clearLoot}
        </button>
      {/if}
    </div>
  {/snippet}
</LootPile>

<style>
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    margin-top: 0.5rem;
    border-top: 1px solid var(--line);
    padding-top: 0.25rem;
  }

  .foot p {
    width: 100%;
    margin: 0.25rem 0 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
</style>
