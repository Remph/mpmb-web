<!--
  The fight's loot pile: what the fallen monsters dropped and what was found afterwards, each "To the Lager" (the
  campaign's Lager, with its own ops), and "All to the Lager" in the head. A row sent says "In the Lager". A single
  magic item can also be handed out to the players (HandOutWindow); its row then follows the hand-out, with its
  answers a tap away.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import { withOffer, withoutOffers, withSent, type Fight, type Loot } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
  import { lootOps } from '../../dm/loot.ts';
  import { treasureIcon } from '../../dm/icons.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import { answered } from '../../offers/offers.ts';
  import type { Offer } from '../../offers/protocol.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { slow } from '../../slow.svelte.ts';
  import HandOutWindow from './HandOutWindow.svelte';
  import Picture from './Picture.svelte';

  interface Props {
    fight: Fight;
    lager: LagerStore | null;
    offers?: OfferStore | null;
    campaigns?: CampaignList | null;
    d: DmTexts;
    t: Texts;
  }

  let { fight, lager, offers = null, campaigns = null, d, t }: Props = $props();
  /** The row whose hand-out window is open. */
  let handing = $state<Loot | null>(null);
  /** What went wrong last: no group for a row, or no answer from the service. */
  let problem: string | null = $state(null);
  let sending = $state(false);

  // The Lager's groups are needed to know where a row goes: read them while the pile is on screen.
  $effect(() => lager?.watch());

  /**
   * A row's hand-out, while it counts: one taken back leaves the row free again. 'gone': the service no longer lists it
   * (it ended over an hour ago).
   */
  const offerOf = (row: Loot): Offer | 'gone' | null => {
    if (row.offer === undefined) return null;
    const offer = offers?.find(row.offer);
    if (!offer) return 'gone';
    return offer.state === 'cancelled' ? null : offer;
  };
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
  const free = (row: Loot): boolean => !row.sent && offerOf(row) === null;
  const open = $derived(fight.loot.filter(free));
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
    if (offer.state === 'won') return fill(d.handedWon, { name: offer.winner ?? '?' });
    if (offer.state === 'taken') return fill(d.handedTaken, { name: offer.winner ?? '' });
    if (offer.state === 'lager') return d.inLager;
    return d.handedGone;
  }

  async function handed(row: Loot, offer: Offer): Promise<void> {
    handing = null;
    const now = encounters.fight;
    if (now) await encounters.setFight(withOffer(now, row.id, offer.id));
  }
  const ready = $derived(Boolean(lager?.on && lager.lager));

  const kindText = (row: Loot) => d[`kind_${row.kind}`];
  const sourceText = (row: Loot) => (row.source ? fill(d.lootFrom, { name: row.source }) : d.lootFound);

  const asking = slow(() => sending);

  /** Sends rows one after the other; the fight marks each one that got through. */
  async function send(rows: readonly Loot[]) {
    if (!lager || sending) return;
    sending = true;
    problem = null;
    const sent = await rows.reduce<Promise<string[]>>(async (before, row) => {
      const done = await before;
      // No answer for the row before: each further one would wait as long, with all the buttons off.
      if (problem === d.lagerFailed) return done;
      const current = lager.lager;
      const plan = current && lootOps(row, current, fight.name, () => crypto.randomUUID());
      if (!plan) {
        problem = d.lagerNoGroup;
        return done;
      }
      const ok = await lager.ask(plan.ops);
      if (!ok) problem = d.lagerFailed;
      return ok ? [...done, row.id] : done;
    }, Promise.resolve([]));
    sending = false;
    // The fight as it is now: a turn may have passed while the rows were on their way.
    const now = encounters.fight;
    if (now && sent.length) await encounters.setFight(sent.reduce((f, id) => withSent(f, id), now));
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
            <b>
              {row.kind === 'coins'
                ? `${row.count} ${d.gold}`
                : row.name}{#if row.kind !== 'coins' && row.count > 1}{' '}× {row.count}{/if}
            </b>
            <span>{kindText(row)} · {sourceText(row)}</span>
          </div>
          {#if row.sent}
            <span class="sent">{d.inLager}</span>
          {:else if offerOf(row)}
            {@const offer = offerOf(row)}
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
    onhanded={(offer) => void handed(row, offer)}
    onlager={() => {
      handing = null;
      void send([row]);
    }}
    onclose={() => (handing = null)}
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

  .sent {
    flex: none;
    color: var(--ok);
    font-weight: 700;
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
