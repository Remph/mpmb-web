<!--
  Handing a loot row out to the players: to everyone at the campaign's table (each answers Want or Pass on their own
  device) or straight to one of them. The game master's campaigns come from the sync service; with several, they pick
  one here. A magic item that MPMB's list or the game master's add-on scripts know (dm/items.svelte.ts) brings its rarity
  and text along, and the window looks as the players will see it; of any other only the name goes.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
  import { handOutText } from '../../dm/items.ts';
  import type { Loot } from '../../dm/encounter.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { Offer } from '../../offers/protocol.ts';
  import Modal from '../../popups/Modal.svelte';
  import { slow } from '../../slow.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { rarityWord } from '../lager/rarity.ts';
  import RadioList from '../RadioList.svelte';
  import ItemPicture from '../offers/ItemPicture.svelte';
  import ScriptsWindow from './ScriptsWindow.svelte';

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
    t: Texts;
  }

  let { row, key, offers, campaigns, onhanded, onlager, onclose, d, t }: Props = $props();

  // Read once when the window opens (an $effect would read again after every answer).
  void untrack(() => campaigns.refresh());

  void dmItems.need();
  const item = $derived(dmItems.find(row.name));
  /** null until one is picked: the row's name may be a version's own already. */
  let picked = $state<string | null>(null);
  const version = $derived(picked ?? item?.version ?? '');
  const text = $derived(item && handOutText(item, version || null));
  const glow = $derived(text ? (text.rarity ? `rarity ${text.rarity.replace(' ', '-')}` : 'plain') : '');
  let scripts = $state(false);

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
    // Tapped before the list is there: the text would stay behind.
    await dmItems.soon();
    const offer = await offers.make(
      {
        campaign: campaign.id,
        name: text?.name ?? row.name,
        rarity: text?.rarity ?? '',
        note: text?.note ?? '',
        to: shownTo,
      },
      key,
    );
    if (offer) onhanded(offer);
    else problem = offers.failed === 'offline' ? d.handOutFailed : d.handOutRefused;
  }
</script>

<Modal
  title={fill(d.handOutTitle, { item: row.name })}
  eyebrow={d.lootPile}
  loot={glow}
  onescape={onclose}
  closeLabel={d.close}
>
  {#if text}
    <div class="picture"><ItemPicture name={text.name} /></div>
    {#if text.rarity}<p class="rarity-word">{rarityWord(text.rarity, t)}</p>{/if}
    {#if item?.choices.length}
      <label class="version">
        <span>{d.handOutVersion}</span>
        <select bind:value={() => version, (choice) => (picked = choice)}>
          <option value="">{d.handOutVersionNone}</option>
          {#each item.choices as choice (choice)}<option value={choice}>{choice}</option>{/each}
        </select>
      </label>
    {/if}
    {#if text.note}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="rules" tabindex="0" role="region" aria-label={t.offerRules}>{text.note}</div>
    {/if}
  {:else if dmItems.items}
    <p class="hint">{fill(d.handOutNoText, { item: row.name })}</p>
    <button type="button" class="flush" onclick={() => (scripts = true)}>{d.scripts}</button>
  {:else}
    <p class="hint part" role="status">{dmItems.failed ? d.itemsFailed : d.itemsReading}</p>
  {/if}
  {#if campaign}
    {#if led.length > 1}
      <div class="part">
        <RadioList
          legend={d.handOutCampaign}
          name="handout-campaign"
          options={led.map((entry) => ({ value: entry.id, title: entry.name, line: entry.group }))}
          value={campaign.id}
          onpick={(id) => (pickedCampaign = id)}
        />
      </div>
    {/if}
    {#if players.length}
      <div class="part">
        <RadioList
          legend={d.handOutTo}
          name="handout-to"
          options={[
            { value: null, title: d.handOutEveryone, line: d.handOutEveryoneLine },
            ...players.map((name) => ({ value: name, title: name, line: d.handOutOne })),
          ]}
          value={shownTo}
          onpick={(player) => (to = player)}
        />
      </div>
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

{#if scripts}<ScriptsWindow onclose={() => (scripts = false)} {d} {t} />{/if}

<style>
  .picture {
    float: right;
    width: 6.5rem;
    height: 6.5rem;
    margin: 0 0 0.5rem 1rem;
  }

  .rarity-word {
    margin: -0.25rem 0 0.75rem;
    color: var(--tone);
    font-size: 1.125rem;
    font-weight: 800;
  }

  .rules {
    max-height: min(12rem, 30dvh);
    margin: 0 0 1rem;
    overflow-y: auto;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .version {
    display: grid;
    gap: 0.25rem;
    margin-bottom: 0.75rem;
  }

  .version span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  select {
    width: 100%;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  .part {
    margin: 0 0 0.75rem;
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
