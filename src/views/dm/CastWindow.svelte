<!--
  "Who plays whom", for "Your turn" on the players' devices: each party name in the fight goes to one of the campaign's
  players (or nobody). A character from Sync is its player's until the game master says otherwise. The fight screen then
  sends only whose turn it is and who is next. Kept in this browser, per campaign.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { castFor } from '../../turns/turns.ts';
  import RadioList from '../RadioList.svelte';
  import Switch from './Switch.svelte';

  interface Props {
    /** The party names in the fight. */
    party: string[];
    campaigns: CampaignList;
    onclose: () => void;
    d: DmTexts;
  }

  let { party, campaigns, onclose, d }: Props = $props();

  // Read once when the window opens.
  void untrack(() => campaigns.refresh());

  const saved = untrack(() => dmSettings.current.turns);
  let on = $state(saved.on || saved.campaign === null);
  const led = $derived((campaigns.list ?? []).filter((campaign) => campaign.leads));
  /** Before the first pick: the campaign that the open one takes its characters from. */
  let pickedCampaign = $state<number | null>(untrack(() => saved.campaign ?? encounters.campaign?.sync?.id ?? null));
  const campaign = $derived(led.find((entry) => entry.id === pickedCampaign) ?? led[0] ?? null);
  const players = $derived(campaign?.players ?? []);
  /** The picks made here, by campaign; the rest comes from what was saved (castFor). */
  let picked = $state<Record<string, Record<string, string>>>({});
  const cast = $derived(
    campaign
      ? castFor(
          party,
          players,
          { ...saved.cast[String(campaign.id)], ...picked[String(campaign.id)] },
          syncParty.players(campaign.id),
        )
      : {},
  );

  function pick(name: string, player: string): void {
    if (!campaign) return;
    const id = String(campaign.id);
    picked = { ...picked, [id]: { ...picked[id], [name]: player } };
  }

  function save(): void {
    const turns = dmSettings.current.turns;
    dmSettings.set({
      turns: {
        on,
        campaign: campaign?.id ?? turns.campaign,
        // Over what was saved: a party member who sits this fight out is still played by the same player in the next.
        cast: campaign
          ? { ...turns.cast, [String(campaign.id)]: { ...turns.cast[String(campaign.id)], ...cast } }
          : turns.cast,
      },
    });
    onclose();
  }
</script>

<Modal title={d.castTitle} eyebrow={d.castEyebrow} onescape={onclose} closeLabel={d.close}>
  {#if campaign}
    <p class="switch"><Switch label={d.castOn} {on} onchange={(value) => (on = value)} /></p>
    {#if led.length > 1}
      <div class="part">
        <RadioList
          legend={d.handOutCampaign}
          name="cast-campaign"
          options={led.map((entry) => ({ value: entry.id, title: entry.name, line: entry.group }))}
          value={campaign.id}
          onpick={(id) => (pickedCampaign = id)}
        />
      </div>
    {/if}
    {#if party.length}
      <div class="pairs">
        {#each party as name (name)}
          <label class="pair">
            <b>{name}</b>
            <select value={cast[name] ?? ''} onchange={(event) => pick(name, event.currentTarget.value)}>
              <option value="">{d.castNobody}</option>
              {#each players as player (player)}<option value={player}>{player}</option>{/each}
            </select>
          </label>
        {/each}
      </div>
    {:else}
      <p class="hint">{d.castNoParty}</p>
    {/if}
    <p class="hint">{d.castHint}</p>
  {:else if campaigns.status === 'loading'}
    <p class="hint" role="status">{d.handOutLoading}</p>
  {:else if campaigns.status === 'ready'}
    <p class="hint">{d.handOutNoCampaign}</p>
  {:else}
    <p class="hint" role="alert">{d.handOutFailed}</p>
  {/if}

  {#snippet actions()}
    {#if campaign}
      <button type="button" class="primary" onclick={save}>{d.castSave}</button>
    {:else}
      <button type="button" class="primary" onclick={onclose}>{d.close}</button>
    {/if}
  {/snippet}
</Modal>

<style>
  .switch,
  .part {
    margin: 0 0 0.75rem;
  }

  .pairs {
    margin: 0 0 0.75rem;
  }

  .pair {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 44px;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--line);
  }

  .pair b {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .pair select {
    flex: none;
    min-height: 44px;
    max-width: 55%;
    padding: 0 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }
</style>
