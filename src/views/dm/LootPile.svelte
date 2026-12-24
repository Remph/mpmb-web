<!--
  A loot pile: the fight's (what the fallen monsters dropped and what was found afterwards) or what a fight left at its
  encounter (LeftLoot.svelte). Each row goes "To the Lager" (the Lager of its campaign, with its own ops), and "All to
  the Lager" is in the head. A row sent says whose Lager it is in. A single magic item can also be handed out to the players (HandOutWindow); its row then follows the hand-out,
  with its answers a tap away.
-->
<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import { withOffer, withoutOffers, withSent, type LeftLoot, type LootChange } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
  import { isFree, lootOps, offerOf } from '../../dm/loot.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { treasureIcon } from '../../dm/icons.ts';
  import type { SyncPlace } from '../../dm/sync-campaign.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { LagerCampaign, LagerStore } from '../../lager/lager.svelte.ts';
  import { POLL_MS } from '../../news/feed.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import { answered } from '../../offers/offers.ts';
  import type { Offer } from '../../offers/protocol.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { slow } from '../../slow.svelte.ts';
  import HandOutWindow from './HandOutWindow.svelte';
  import { lootText } from './loot-text.ts';
  import LootCampaignWindow from './LootCampaignWindow.svelte';
  import Picture from './Picture.svelte';

  interface Props {
    /** What is in it, each row with the fight it comes from. */
    rows: readonly LeftLoot[];
    /** The fight's name, which the Lager notes as where an item comes from. */
    name: string;
    /** The game master's campaign it belongs to. */
    campaignId: string;
    /** The characters there are, for handing out (HandOutWindow.svelte). */
    party: readonly string[];
    /** That campaign on Sync, where the loot goes. */
    place: SyncPlace;
    lager: LagerStore | null;
    offers?: OfferStore | null;
    campaigns?: CampaignList | null;
    /** A line under the heading, and what stands under the rows. */
    line?: string;
    foot?: Snippet;
    d: DmTexts;
    t: Texts;
  }

  let {
    rows,
    name,
    campaignId,
    party,
    place,
    lager,
    offers = null,
    campaigns = null,
    line = '',
    foot,
    d,
    t,
  }: Props = $props();
  const { at, led, linked } = $derived(place);
  const titleId = $props.id();
  /** The row whose hand-out window is open. */
  let handing = $state<LeftLoot | null>(null);
  /** What went wrong last: no group for a row, or no answer from the service. */
  let problem: string | null = $state(null);
  const sending = $derived(rows.some((row) => encounters.underway.includes(row.id)));

  /** Whose Lager to read: none while it isn't clear, so that no other campaign's stands in for it. */
  const from = $derived.by((): LagerCampaign => {
    if (typeof at === 'number') return at;
    // In no campaign: the service answers with what it says then.
    return !campaigns || (at === null && campaigns.list !== null) ? null : 'none';
  });
  // The Lager's groups are needed to know where a row goes: read them while the pile is on screen.
  $effect(() => {
    const campaign = from;
    const store = lager;
    if (!store) return undefined;
    return untrack(() => {
      const unpin = store.pin(campaign);
      const stop = store.watch();
      return () => {
        stop();
        unpin();
      };
    });
  });
  // The campaigns say which are this player's and which they lead; asked for until the service answers, or a page
  // opened before the Wi-Fi was there would send no loot all evening, and no "Your turn" either, which waits for the
  // same list.
  $effect(() => {
    const store = campaigns;
    if (!store || !lager?.on || store.list !== null) return;
    void untrack(() => store.refresh());
    const timer = setInterval(() => void store.refresh(), POLL_MS);
    return () => clearInterval(timer);
  });
  const several = $derived((campaigns?.list?.length ?? 0) > 1);
  const nameOf = (id: number): string | undefined => campaigns?.named(id)?.name;
  const inLager = (campaign: string | undefined): string => (campaign ? fill(d.inLagerOf, { campaign }) : d.inLager);

  // The service forgets a hand-out an hour after it ended, so a row taken back drops its mark now: later it would
  // read "handed out" and could never go to the Lager.
  $effect(() => {
    const back = rows.filter((row) => row.offer !== undefined && offers?.find(row.offer)?.state === 'cancelled');
    if (!back.length) return;
    untrack(() => changeLoot(back, (ids) => withoutOffers(ids)));
  });
  /** Changes rows fight by fight: a pile left at an encounter can hold those of several. */
  async function changeLoot(changed: readonly LeftLoot[], change: (ids: string[]) => LootChange): Promise<void> {
    const fights = [...new Set(changed.map((row) => row.fight))];
    await Promise.all(
      fights.map((fight) =>
        encounters.changeLoot(fight, change(changed.filter((row) => row.fight === fight).map((row) => row.id))),
      ),
    );
  }
  const open = $derived(rows.filter((row) => isFree(row, offers)));
  /** One magic item (not a stack) goes to one player. */
  const handable = (row: LeftLoot): boolean => Boolean(offers?.on) && row.kind === 'magic' && row.count === 1;
  // Read ahead of the first tap, so the hand-out window opens with the item's text instead of growing under a finger.
  // Only for a row that can go out: what an old fight left doesn't start an engine each time its page opens for nothing.
  // Not again after a failed read: every change of the fight comes by here, and a script that never ends would keep an
  // engine running beside it. The window asks once more when it opens.
  $effect(() => {
    if (open.some(handable)) untrack(() => void (dmItems.failed || dmItems.need()));
  });

  /** The row's line once handed out: how the hand-out stands. */
  function handedText(offer: Offer | 'gone'): string {
    if (offer === 'gone') return d.handedGone;
    if (offer.state === 'open')
      return fill(d.handedWaiting, { answered: answered(offer), asked: offer.replies.length });
    if (offer.state === 'contested') return d.handedContested;
    if (offer.state === 'rolling') return d.handedRolling;
    if (offer.state === 'won') return offer.winner === null ? d.handedLeft : fill(d.handedWon, { name: offer.winner });
    if (offer.state === 'taken') return fill(d.handedTaken, { name: offer.winner ?? '' });
    if (offer.state === 'lager') return inLager(nameOf(offer.campaign));
    return d.handedGone;
  }

  async function handed(row: LeftLoot, offer: Offer): Promise<void> {
    handing = null;
    await encounters.changeLoot(row.fight, withOffer(row.id, offer.id));
  }
  const ready = $derived(Boolean(lager?.on && (at === 'ask' || (at === from && lager.lager))));

  /** The question which campaign this is: the rows that wait for its answer, or [] when only the answer changes. */
  let which = $state<readonly LeftLoot[] | null>(null);
  async function answer(campaign: number): Promise<void> {
    const waiting = which ?? [];
    which = null;
    dmSettings.answerCampaign(campaignId, campaign);
    if (!waiting.length || !lager) return;
    // Its Lager is pinned once the answer is through the page.
    await tick();
    await lager.refresh();
    await send(waiting);
  }

  const kindText = (row: LeftLoot) => d[`kind_${row.kind}`];
  const sourceText = (row: LeftLoot) => (row.source ? fill(d.lootFrom, { name: row.source }) : d.lootFound);

  const asking = slow(() => sending);

  /** Sends rows one after the other; the pile marks each one that got through. */
  async function send(chosen: readonly LeftLoot[]) {
    if (!lager || sending) return;
    if (at === 'ask') {
      which = chosen;
      return;
    }
    const store = lager;
    const campaign = from;
    const whose = typeof campaign === 'number' ? nameOf(campaign) : undefined;
    problem = null;
    await encounters.onTheWay(
      chosen.map((row) => row.id),
      async () => {
        const sent = await chosen.reduce<Promise<LeftLoot[]>>(async (before, row) => {
          const done = await before;
          // No answer for the row before: each further one would wait as long, with all the buttons off.
          if (problem === d.lagerFailed || problem === d.lagerUnread) return done;
          if (!store.lager) {
            problem = d.lagerUnread;
            return done;
          }
          const plan = lootOps(row, store.lager, name, () => crypto.randomUUID());
          if (!plan) {
            problem = d.lagerNoGroup;
            return done;
          }
          const ok = await store.ask(plan.ops, campaign);
          if (!ok) problem = d.lagerFailed;
          return ok ? [...done, row] : done;
        }, Promise.resolve([]));
        // Wherever the rows are by now: a turn may have passed on the way, or the fight ended.
        await changeLoot(sent, (ids) => withSent(ids, whose));
      },
    );
  }
</script>

<section class="panel" aria-labelledby={titleId}>
  <div class="head">
    <div class="title">
      <h2 id={titleId}>{d.lootPile}</h2>
      {#if line}<p>{line}</p>{/if}
    </div>
    {#if open.length > 1}
      <button type="button" disabled={!ready || sending} onclick={() => send(open)}>{d.allToLager}</button>
    {/if}
  </div>
  {#if rows.length}
    <ul>
      {#each rows as row (row.id)}
        <li>
          <Picture picture={row.picture} icon={treasureIcon(row.name, row.kind)} />
          <div class="what">
            <b>{lootText(row, d)}</b>
            <span>{kindText(row)} · {sourceText(row)}</span>
          </div>
          {#if row.sent}
            <span class="sent">{inLager(row.lager)}</span>
          {:else if offerOf(row, offers)}
            {const offer = $derived(offerOf(row, offers))}
            {#if offer}
              <span class="sent">{handedText(offer)}</span>
              {#if offer !== 'gone' && offers}
                {const store = $derived(offers)}
                <button type="button" class="flush" onclick={() => (store.opened = offer.id)}>
                  {d.handOutAnswers}
                </button>
              {/if}
            {/if}
          {:else}
            <span class="moves">
              {#if handable(row)}
                <button type="button" disabled={offers?.busy} onclick={() => (handing = row)}>{d.handOut}</button>
              {/if}
              <button type="button" disabled={!ready || sending} onclick={() => send([row])}>{d.toLager}</button>
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint">{d.lootNone}</p>
  {/if}
  <!-- Also with a single campaign on Sync, unless this one's characters come from there: the game master may only play
       in that one, and this one isn't on Sync at all. -->
  {#if open.length && typeof at === 'number' && campaigns?.list && (several || !linked)}
    <div class="goes">
      <p class="hint">{fill(d.goesToLager, { campaign: nameOf(at) ?? '' })}</p>
      {#if several && !linked}
        <button type="button" class="flush" disabled={sending} onclick={() => (which = [])}>{d.change}</button>
      {/if}
    </div>
  {/if}
  {#if lager && !lager.on}
    <!-- A build without a sync service offers no code on the start page, so don't send the DM looking for one. -->
    <p class="hint">{lager.available ? d.lagerOff : d.lagerNoService}</p>
  {/if}
  <p class="hint asking" role="status">{asking.now ? d.syncAsking : ''}</p>
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
  {@render foot?.()}
</section>

{#if handing && offers && campaigns}
  {const row = $derived(handing)}
  <HandOutWindow
    {row}
    key={`${row.fight}:${row.id}`}
    {offers}
    {campaigns}
    {led}
    {party}
    onhanded={(offer) => {
      if (led === 'ask') dmSettings.answerCampaign(campaignId, offer.campaign);
      return handed(row, offer);
    }}
    onlager={() => {
      handing = null;
      void send([row]);
    }}
    onclose={() => (handing = null)}
    {d}
    {t}
  />
{/if}

{#if which && campaigns?.list}
  <LootCampaignWindow
    campaigns={campaigns.list}
    now={typeof at === 'number' ? at : null}
    action={which.length ? d.toLager : d.castSave}
    onpick={(campaign) => void answer(campaign)}
    onclose={() => (which = null)}
    {d}
    {t}
  />
{/if}

<style>
  .panel {
    min-width: 0;
    margin: 0;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 0.5rem;
  }

  .title {
    min-width: 0;
  }

  .title p {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
    overflow-wrap: anywhere;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  ul {
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.5rem;
    padding: 0.375rem 0;
    border-top: 1px solid var(--line);
  }

  .what {
    display: grid;
    flex: 1 1 9rem;
    min-width: 0;
  }

  .what b {
    overflow-wrap: anywhere;
  }

  .what span {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  li button {
    flex: none;
  }

  .moves {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  /* It can name a campaign: a long one wraps instead of running out of the column. */
  .sent {
    min-width: 0;
    color: var(--ok);
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .goes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 0.75rem;
    margin-top: 0.5rem;
  }

  .goes .hint {
    flex: 1 1 9rem;
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .hint {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .asking:empty {
    margin: 0;
  }

  .problem {
    margin: 0.5rem 0 0;
    color: var(--danger);
    font-size: 0.875rem;
  }
</style>
