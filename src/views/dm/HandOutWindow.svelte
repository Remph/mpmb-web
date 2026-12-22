<!--
  Handing a loot row out to the players: to everyone at the campaign's table (each answers Want or Pass on their own
  device) or straight to one of them. The game master's campaigns come from the sync service; with several, they pick
  one here.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Loot } from '../../dm/encounter.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { Offer } from '../../offers/protocol.ts';
  import Modal from '../../popups/Modal.svelte';
  import { slow } from '../../slow.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';

  interface Props {
    row: Loot;
    /** Names this row of this fight, so trying again after a lost answer makes one hand-out (OfferStore.make). */
    key: string;
    offers: OfferStore;
    campaigns: CampaignList;
    /** The row went out: its offer. */
    onhanded: (offer: Offer) => void;
    /** "To the Lager instead". */
    onlager: () => void;
    onclose: () => void;
    d: DmTexts;
  }

  let { row, key, offers, campaigns, onhanded, onlager, onclose, d }: Props = $props();

  // Read once when the window opens (an $effect would read again after every answer).
  void untrack(() => campaigns.refresh());

  const led = $derived((campaigns.list ?? []).filter((campaign) => campaign.leads));
  let pickedCampaign = $state<number | null>(null);
  const campaign = $derived(led.find((entry) => entry.id === pickedCampaign) ?? led[0] ?? null);
  /** The players at the table, without the game master. */
  const players = $derived((campaign?.players ?? []).filter((name) => name !== campaign?.gm));
  /** null: everyone. */
  let to = $state<string | null>(null);
  const shownTo = $derived(to !== null && players.includes(to) ? to : null);
  let problem = $state('');
  const asking = slow(() => offers.busy);

  async function send(): Promise<void> {
    if (!campaign || offers.busy) return;
    problem = '';
    const offer = await offers.make({ campaign: campaign.id, name: row.name, to: shownTo }, key);
    if (offer) onhanded(offer);
    else problem = offers.failed === 'offline' ? d.handOutFailed : d.handOutRefused;
  }
</script>

<Modal title={fill(d.handOutTitle, { item: row.name })} eyebrow={d.lootPile} onescape={onclose} closeLabel={d.close}>
  {#if campaign}
    {#if led.length > 1}
      <fieldset>
        <legend>{d.handOutCampaign}</legend>
        {#each led as entry (entry.id)}
          <label class="row">
            <input
              type="radio"
              name="handout-campaign"
              checked={campaign.id === entry.id}
              onchange={() => (pickedCampaign = entry.id)}
            />
            <span><b>{entry.name}</b><small>{entry.group}</small></span>
          </label>
        {/each}
      </fieldset>
    {/if}
    {#if players.length}
      <fieldset>
        <legend>{d.handOutTo}</legend>
        <label class="row">
          <input type="radio" name="handout-to" checked={shownTo === null} onchange={() => (to = null)} />
          <span><b>{d.handOutEveryone}</b><small>{d.handOutEveryoneLine}</small></span>
        </label>
        {#each players as name (name)}
          <label class="row">
            <input type="radio" name="handout-to" checked={shownTo === name} onchange={() => (to = name)} />
            <span><b>{name}</b><small>{d.handOutOne}</small></span>
          </label>
        {/each}
      </fieldset>
      <p class="hint">{d.handOutHint}</p>
    {:else}
      <p class="hint">{fill(d.handOutNoPlayers, { campaign: campaign.name })}</p>
    {/if}
  {:else if campaigns.status === 'loading'}
    <p class="hint" role="status">{d.handOutLoading}</p>
  {:else if campaigns.status === 'ready'}
    <p class="hint">{d.handOutNoCampaign}</p>
  {:else}
    <p class="hint" role="alert">{d.handOutFailed}</p>
  {/if}
  <p class="hint" role="status">{asking.now ? d.syncAsking : ''}</p>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}

  {#snippet actions()}
    <button type="button" class="quiet" onclick={onlager}>{d.handOutLager}</button>
    {#if campaign && players.length}
      <button type="button" class="primary" disabled={offers.busy} onclick={() => void send()}>{d.handOut}</button>
    {/if}
  {/snippet}
</Modal>

<style>
  fieldset {
    display: grid;
    gap: 0.5rem;
    margin: 0 0 0.75rem;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    cursor: pointer;
  }

  .row:has(input:checked) {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .row input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }

  .row span {
    display: grid;
    min-width: 0;
  }

  .row b {
    overflow-wrap: anywhere;
  }

  .row small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .problem {
    margin: 0.75rem 0 0;
    color: var(--danger);
    font-weight: 700;
  }
</style>
