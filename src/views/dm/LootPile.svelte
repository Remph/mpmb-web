<!--
  The fight's loot pile: what the fallen monsters dropped and what was found afterwards, each "To the Lager" (the
  Lager of the fight's campaign, with its own ops), and "All to the Lager" in the head. A row sent says whose Lager it
  is in. A single magic item can also be handed out to the players (HandOutWindow); its row then follows the hand-out,
  with its answers a tap away.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import { withOffer, withoutOffers, withSent, type Fight, type Loot } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
  import { isFree, lootOps, offerOf } from '../../dm/loot.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { treasureIcon } from '../../dm/icons.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { LagerCampaign, LagerStore } from '../../lager/lager.svelte.ts';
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
    fight: Fight;
    lager: LagerStore | null;
    offers?: OfferStore | null;
    campaigns?: CampaignList | null;
    /** The fight's campaign on Sync, whose Lager gets the loot (sync-campaign.ts). */
    at?: number | 'ask' | null;
    /** The same for hand-outs, which only its game master can make. */
    led?: number | 'ask' | null;
    /** It is the one its campaign takes the characters from: nothing to change here. */
    linked?: boolean;
    d: DmTexts;
    t: Texts;
  }

  let { fight, lager, offers = null, campaigns = null, at = null, led = null, linked = false, d, t }: Props = $props();
  /** The row whose hand-out window is open. */
  let handing = $state<Loot | null>(null);
  /** What went wrong last: no group for a row, or no answer from the service. */
  let problem: string | null = $state(null);
  const sending = $derived(fight.loot.some((row) => encounters.underway.includes(row.id)));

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
  const several = $derived((campaigns?.list?.length ?? 0) > 1);
  const nameOf = (id: number): string | undefined => campaigns?.named(id)?.name;
  const inLager = (campaign: string | undefined): string => (campaign ? fill(d.inLagerOf, { campaign }) : d.inLager);

  // The service forgets a hand-out an hour after it ended, so a row taken back drops its mark now: later it would
  // read "handed out" and could never go to the Lager.
  $effect(() => {
    const back = fight.loot
      .filter((row) => row.offer !== undefined && offers?.find(row.offer)?.state === 'cancelled')
      .map((row) => row.id);
    if (!back.length) return;
    untrack(() => {
      const now = encounters.fight;
      if (now) void encounters.setFight(withoutOffers(now, back));
    });
  });
  const open = $derived(fight.loot.filter((row) => isFree(row, offers)));
  /** One magic item (not a stack) goes to one player. */
  const handable = (row: Loot): boolean => Boolean(offers?.on) && row.kind === 'magic' && row.count === 1;
  // Read ahead of the first tap, so the hand-out window opens with the item's text instead of growing under a finger.
  // Not again after a failed read: every change of the fight comes by here, and a script that never ends would keep an
  // engine running beside it. The window asks once more when it opens.
  $effect(() => {
    if (fight.loot.some(handable)) untrack(() => void (dmItems.failed || dmItems.need()));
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

  async function handed(row: Loot, offer: Offer): Promise<void> {
    handing = null;
    const now = encounters.fight;
    if (now) await encounters.setFight(withOffer(now, row.id, offer.id));
  }
  const ready = $derived(Boolean(lager?.on && (at === 'ask' || (at === from && lager.lager))));

  /** The question which campaign this is: the rows that wait for its answer, or [] when only the answer changes. */
  let which = $state<readonly Loot[] | null>(null);
  async function answer(campaign: number): Promise<void> {
    const rows = which ?? [];
    which = null;
    dmSettings.answerCampaign(fight.campaignId, campaign);
    if (!rows.length || !lager) return;
    // Its Lager is pinned once the answer is through the page.
    await tick();
    await lager.refresh();
    await send(rows);
  }

  const kindText = (row: Loot) => d[`kind_${row.kind}`];
  const sourceText = (row: Loot) => (row.source ? fill(d.lootFrom, { name: row.source }) : d.lootFound);

  const asking = slow(() => sending);

  /** Sends rows one after the other; the fight marks each one that got through. */
  async function send(rows: readonly Loot[]) {
    if (!lager || sending) return;
    if (at === 'ask') {
      which = rows;
      return;
    }
    const store = lager;
    const campaign = from;
    const name = typeof campaign === 'number' ? nameOf(campaign) : undefined;
    problem = null;
    await encounters.onTheWay(
      rows.map((row) => row.id),
      async () => {
        const sent = await rows.reduce<Promise<string[]>>(async (before, row) => {
          const done = await before;
          // No answer for the row before: each further one would wait as long, with all the buttons off.
          if (problem === d.lagerFailed || problem === d.lagerUnread) return done;
          if (!store.lager) {
            problem = d.lagerUnread;
            return done;
          }
          const plan = lootOps(row, store.lager, fight.name, () => crypto.randomUUID());
          if (!plan) {
            problem = d.lagerNoGroup;
            return done;
          }
          const ok = await store.ask(plan.ops, campaign);
          if (!ok) problem = d.lagerFailed;
          return ok ? [...done, row.id] : done;
        }, Promise.resolve([]));
        // The fight as it is now: a turn may have passed while the rows were on their way.
        const now = encounters.fight;
        if (now && sent.length) await encounters.setFight(sent.reduce((f, id) => withSent(f, id, name), now));
      },
    );
  }
</script>

<section class="panel" aria-labelledby="loot-title">
  <div class="head">
    <h2 id="loot-title">{d.lootPile}</h2>
    {#if open.length > 1}
      <button type="button" disabled={!ready || sending} onclick={() => send(open)}>{d.allToLager}</button>
    {/if}
  </div>
  {#if fight.loot.length}
    <ul>
      {#each fight.loot as row (row.id)}
        <li>
          <Picture picture={row.picture} icon={treasureIcon(row.name, row.kind)} />
          <div class="what">
            <b>{lootText(row, d)}</b>
            <span>{kindText(row)} · {sourceText(row)}</span>
          </div>
          {#if row.sent}
            <span class="sent">{inLager(row.lager)}</span>
          {:else if offerOf(row, offers)}
            {@const offer = offerOf(row, offers)}
            {#if offer}
              <span class="sent">{handedText(offer)}</span>
              {#if offer !== 'gone' && offers}
                {@const store = offers}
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
</section>

{#if handing && offers && campaigns}
  {@const row = handing}
  <HandOutWindow
    {row}
    key={`${fight.id}:${row.id}`}
    {offers}
    {campaigns}
    {led}
    onhanded={(offer) => {
      if (led === 'ask') dmSettings.answerCampaign(fight.campaignId, offer.campaign);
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
