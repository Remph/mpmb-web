<!--
  "Who plays whom", for "Your turn" on the players' devices: each party name in the fight goes to one of the campaign's
  players (or nobody). A character from Sync is its player's until the game master says otherwise. The fight screen then
  sends only whose turn it is and who is next. Kept in this browser, per campaign; the fight says which one it is, and
  where it can't, the game master picks it here for its next fights too.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { turnsOnFor, withTurnsOn } from '../../dm/settings.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { castFor, NOBODY } from '../../turns/turns.ts';
  import RadioList from '../RadioList.svelte';
  import Switch from './Switch.svelte';

  interface Props {
    /** The party names in the fight. */
    party: string[];
    /** The game master's own campaign it is fought in. */
    campaignId: string;
    /** That campaign on Sync, where it is known and theirs (sync-campaign.ts). */
    led: number | 'ask' | null;
    /** It takes its characters from there: nothing to pick. */
    linked: boolean;
    campaigns: CampaignList;
    onclose: () => void;
    d: DmTexts;
  }

  let { party, campaignId, led: start, linked, campaigns, onclose, d }: Props = $props();

  // Read once when the window opens.
  void untrack(() => campaigns.refresh());

  const saved = untrack(() => dmSettings.current.turns);
  const led = $derived((campaigns.list ?? []).filter((campaign) => campaign.leads));
  let pickedCampaign = $state<number | null>(null);
  const campaign = $derived(led.find((entry) => entry.id === (pickedCampaign ?? start)) ?? null);
  /** The game master can say which it is: several could be, or the fight's isn't one of theirs. */
  const asks = $derived(!linked && (led.length > 1 || (led.length > 0 && !campaign)));
  /** The switch, once it was touched. On for a campaign that never had it: that is what this window is opened for. */
  let switched = $state<boolean | null>(null);
  const on = $derived(switched ?? (campaign ? (saved.by[String(campaign.id)] ?? true) : true));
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
    if (campaign) {
      const { id } = campaign;
      const picks = Object.fromEntries(
        Object.entries(picked[String(id)] ?? {}).map(([name, player]) => [name, player || NOBODY]),
      );
      dmSettings.set(({ turns, syncCampaigns }) => {
        // Only what was picked here, over what was saved: a party member who sits this fight out is still played by
        // the same player in the next, and one nobody picked for goes with what Sync says by then.
        const cast = { ...turns.cast, [String(id)]: { ...turns.cast[String(id)], ...picks } };
        return {
          turns: withTurnsOn({ ...turns, cast }, id, on),
          ...(asks ? { syncCampaigns: { ...syncCampaigns, [campaignId]: id } } : {}),
        };
      });
    }
    onclose();
  }
</script>

<Modal title={d.castTitle} eyebrow={d.castEyebrow} onescape={onclose} closeLabel={d.close}>
  {#if asks}
    <div class="part">
      <RadioList
        legend={d.whichCampaign}
        name="cast-campaign"
        options={led.map((entry) => ({ value: entry.id, title: entry.name, line: entry.group }))}
        value={campaign?.id}
        onpick={(id) => (pickedCampaign = id)}
      />
    </div>
  {:else if campaign && led.length > 1}
    <p class="hint part">{fill(d.castLinked, { campaign: campaign.name })}</p>
  {/if}
  {#if campaign}
    <p class="switch"><Switch label={d.castOn} {on} onchange={(value) => (switched = value)} /></p>
    <!-- It shows on for a campaign that never had it, but closing the window with the X leaves it off. -->
    {#if on && !turnsOnFor(saved, campaign.id)}<p class="hint part">{d.castNotYet}</p>{/if}
    {#if party.length}
      <div class="pairs">
        {#each party as name (name)}
          <label class="pair">
            <b>{name}</b>
            <select value={cast[name]?.trim() ?? ''} onchange={(event) => pick(name, event.currentTarget.value)}>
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
  {:else if asks}
    <!-- The list above asks; who plays whom comes after its answer. -->
  {:else if campaigns.status === 'loading'}
    <p class="hint" role="status">{d.handOutLoading}</p>
  {:else if campaigns.status === 'ready'}
    <p class="hint">{d.castNoCampaign}</p>
  {:else}
    <p class="hint" role="alert">{d.handOutFailed}</p>
  {/if}

  {#snippet actions()}
    {#if campaign || asks}
      <button type="button" class="primary" disabled={!campaign} onclick={save}>{d.castSave}</button>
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

  .hint.part {
    margin-bottom: 0.75rem;
  }
</style>
