<!--
  Hand-outs on every device, over whatever is on screen (phones too): the game master's offer to answer Want or
  Pass, the roll-off, the item won and which character it goes into, the game master's call when several want it,
  and how an offer the player wanted ended. One window at a time, the most urgent first (src/offers/offers.ts).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import {
    answered,
    charactersFor,
    nextWindow,
    owes,
    replyOf,
    wanting,
    type OfferWindow,
  } from '../../offers/offers.ts';
  import type { Offer, OfferReply } from '../../offers/protocol.ts';
  import Modal from '../../popups/Modal.svelte';
  import { offerItemText, type OfferItemText } from '../../offers/item-text.ts';
  import { readOnly, type Session } from '../../session.svelte.ts';
  import { rarityWord } from '../lager/rarity.ts';
  import { slow } from '../../slow.svelte.ts';
  import { placeName } from '../../lager/take-store.ts';
  import { GOES_ON } from '../../lager/mpmb-item.ts';
  import RadioList from '../RadioList.svelte';
  import ItemPicture from './ItemPicture.svelte';
  import { putIn, type PutInResult } from './put-in.ts';
  import RollOffDie from './RollOffDie.svelte';

  interface Props {
    session: Session;
    /** Shows a character (the address follows); answers once it is open, false when it can't be. */
    openCharacter: (id: string) => Promise<boolean>;
    t: Texts;
  }

  let { session, openCharacter, t }: Props = $props();
  const offers = $derived(session.offers);

  // The campaigns say which offers this player decides as game master and where a won item can go. Read again when
  // another player signs in here, or an offer comes from a campaign the list doesn't have yet.
  const player = $derived(offers.player());
  // Read at once when a player signs in; untracked, or the store's own changes would start the watch over.
  $effect(() => {
    void player;
    const store = offers;
    return untrack(() => store.watch());
  });
  const unknown = $derived(offers.list.some((offer) => !session.campaigns.named(offer.campaign)));
  $effect(() => {
    if (player !== null || unknown) void untrack(() => session.campaigns.refresh());
  });

  const leads = (campaign: number): boolean => Boolean(session.campaigns.named(campaign)?.leads);

  const shown: OfferWindow | null = $derived.by(() => {
    const me = player;
    if (me === null) return null;
    const asked = offers.opened === null ? undefined : offers.find(offers.opened);
    if (asked) return { kind: 'decide', offer: asked };
    return nextWindow(offers.list, me, leads, {
      closed: new Set(offers.closed),
      followed: new Set(offers.followed),
    });
  });

  // What the item does, before Want or Pass and once won, and its rarity for every window: the note the game master's
  // app sent along. Without one (an item it didn't know), or with one cut short, it is looked up in MPMB's list of the
  // character open here (its sources, its imported scripts).
  const whole = (offer: Offer): boolean => offer.note !== '' && !offer.note.endsWith(GOES_ON);
  const lookFor = $derived(shown && !whole(shown.offer) ? shown.offer.name : null);
  const lookIn = $derived(session.current && !readOnly(session.current.status) ? session.current.meta.id : null);
  const opening = $derived(session.current?.status === 'opening');
  let looked: { name: string; id: string; found: OfferItemText | null } | null = $state(null);
  $effect(() => {
    const name = lookFor;
    const id = lookIn;
    if (name === null || id === null) return;
    let live = true;
    void untrack(() => session.magicItem(name)).then((detail) => {
      if (live) looked = { name, id, found: detail ? offerItemText(detail) : null };
    });
    return () => {
      live = false;
    };
  });
  /**
   * The looked-up text for this offer; null when the open character's sources don't list the item, undefined while
   * there is no answer yet (or nothing to look in). A text once found stays while another character opens: putting a
   * won item into one that isn't open yet would swap it for "open a character" halfway.
   */
  const lookup = (offer: Offer): OfferItemText | null | undefined =>
    looked?.name === offer.name && (looked.found || looked.id === lookIn) ? looked.found : undefined;
  /** The note, unless it was cut short and the open character's list has all of it. */
  const noteOf = (offer: Offer): string => (whole(offer) || !lookup(offer)?.text ? offer.note : '');
  /** Whether the window can only ask the player to open a character. */
  const nowhereToLook = (offer: Offer): boolean =>
    !offer.note && !offer.rarity && lookup(offer) === undefined && lookIn === null && !opening;

  const later = (offer: Offer) => offers.close(offer);
  /** Closes a window that shows what the item does. */
  const laterRead = (offer: Offer) => offers.close(offer, nowhereToLook(offer));
  $effect(() => {
    if (lookIn !== null) untrack(() => offers.reopenUnread());
  });
  // Each read of the list, and each window closed, looks for closed ones to bring back. Never while another is on
  // screen: the two have their buttons in the same place, so a tap meant for one item would answer for the other.
  $effect(() => {
    void offers.list;
    const me = player;
    if (me !== null && shown === null) untrack(() => offers.remindDue((offer) => owes(offer, me, leads)));
  });

  // The game master's answers window, once open (by itself when several want it), stays through the roll-off and its
  // end, until they close it.
  $effect(() => {
    if (shown?.kind === 'decide' && offers.opened === null) {
      const id = shown.offer.id;
      untrack(() => (offers.opened = id));
    }
  });

  /** The item's rarity, for the window's glow: the game master's word, else what the open character's list says. */
  const rarityOf = (offer: Offer) => offer.rarity || (!noteOf(offer) && lookup(offer)?.rarity) || '';
  const glowOf = (offer: Offer): string => {
    const rarity = rarityOf(offer);
    return rarity ? `rarity ${rarity.replace(' ', '-')}` : 'plain';
  };
  /** Whether a roll-off is on, or decided the hand-out. */
  const rolledOff = (offer: Offer): boolean =>
    offer.state === 'rolling' || offer.replies.some((reply) => reply.roll !== null);
  const inRollOff = (reply: OfferReply): boolean => reply.rolling || reply.roll !== null;
  /** The player's own die first: it is the one they look for. */
  const ownFirst = (replies: OfferReply[]): OfferReply[] => [
    ...replies.filter((reply) => reply.player === player),
    ...replies.filter((reply) => reply.player !== player),
  ];

  /**
   * The line beside a name in the answers: Wants it, Passes, not answered yet; in a roll-off their roll, still rolling,
   * or out (lost a tie), also once it is decided. Those who never wanted it keep their answer.
   */
  function replyText(offer: Offer, reply: OfferReply): string {
    if (rolledOff(offer) && reply.answer === 'want') {
      if (reply.roll !== null) return String(reply.roll);
      return reply.rolling ? t.offerRolling : t.offerOut;
    }
    if (reply.answer === 'want') return t.offerWants;
    if (reply.answer === 'pass') return t.offerPasses;
    return t.offerWaiting;
  }
  // The won window: which character, and how the last try went.
  let picked = $state<string | null>(null);
  let putting = $state(false);
  let result = $state<PutInResult | null>(null);
  let resultFor = $state<number | null>(null);
  const firstCampaign = $derived(session.campaigns.list?.[0]?.id ?? null);
  const wonOffer = $derived(shown?.kind === 'won' ? shown.offer : null);
  const choice = $derived(
    wonOffer ? charactersFor(wonOffer, session.characters, firstCampaign) : { list: [], inCampaign: true },
  );
  const into = $derived(
    choice.list.find((meta) => meta.id === picked) ??
      choice.list.find((meta) => meta.id === session.current?.meta.id) ??
      choice.list[0] ??
      null,
  );
  const pendingName = $derived.by(() => {
    const pending = wonOffer && offers.pendingFor(wonOffer.id);
    if (!pending) return null;
    return session.characters.find((meta) => meta.id === pending.character)?.name || pending.place;
  });

  async function put(offer: Offer): Promise<void> {
    if (putting || (!into && !pendingName)) return;
    putting = true;
    resultFor = offer.id;
    result = null;
    try {
      result = await putIn(session, offers, offer, into?.id ?? '', openCharacter, t.unnamed);
    } finally {
      putting = false;
    }
  }

  /**
   * The winner has the item already (written in by hand, or no free row): it is listed in the Lager with the picked
   * character, or with the player when this device has none, and no sheet changes. Safe to send again after a lost
   * answer: the service lists it once.
   */
  async function haveIt(offer: Offer): Promise<void> {
    result = null;
    resultFor = offer.id;
    const place = placeName(into ? into.name || t.unnamed : (player ?? ''));
    if (await offers.taken({ offer: offer.id, character: into?.id ?? '', place, name: offer.name })) return;
    result = offers.failed === 'offline' ? 'offline' : 'refused';
  }

  function resultText(name: string): string {
    if (resultFor !== wonOffer?.id || result === null || result === 'done') return '';
    const texts: Record<Exclude<PutInResult, 'done'>, string> = {
      full: t.offerFull,
      notTaken: t.offerNotTaken,
      readOnly: t.offerReadOnly,
      offline: t.offerOffline,
      refused: t.offerRefused,
    };
    return fill(texts[result], { name });
  }

  /** An answer takes its time: the buttons are off meanwhile, so the window says why. */
  const asking = slow(() => offers.busy);
  const gmOf = (offer: Offer): string => offer.by || '?';
  const campaignName = (offer: Offer): string => session.campaigns.named(offer.campaign)?.name ?? '';
  const failedText = $derived(
    offers.failed === 'offline' ? t.offerOffline : offers.failed === 'refused' ? t.offerRefused : '',
  );
</script>

<!-- What it is: its drawing beside the text, its rarity in the rarity's colour, and who can use it. -->
{#snippet item(offer: Offer)}
  {@const found = noteOf(offer) ? null : lookup(offer)}
  {@const rarity = rarityOf(offer)}
  {@const said = found ? /attunement/i.test(found.prerequisite) : false}
  {@const needs = found
    ? [found.attunement && !said ? t.needsAttunement : '', found.prerequisite].filter(Boolean).join(' · ')
    : ''}
  <div class="picture" class:small={rolledOff(offer)}><ItemPicture name={offer.name} /></div>
  {#if rarity || needs}
    <p class="item">
      {#if rarity}<b>{rarityWord(rarity, t)}</b>{/if}
      {#if needs}<span class="needs">{needs}</span>{/if}
    </p>
  {/if}
{/snippet}

{#snippet lookedUp(offer: Offer)}
  {@const found = lookup(offer)}
  {@const note = noteOf(offer)}
  {#if note}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="rules" tabindex="0" role="region" aria-label={t.offerRules}>{note}</div>
  {:else if nowhereToLook(offer)}
    <p class="hint first">{t.offerOpenToRead}</p>
  {:else if offer.rarity && !found}
    <!-- The game master's word for its rarity is all there is to say. -->
  {:else if found === undefined}
    <p class="hint first" role="status">{opening ? t.opening : t.magicItemsLoading}</p>
  {:else if found === null}
    <p class="hint first">{fill(t.offerUnknownItem, { gm: gmOf(offer) })}</p>
  {:else if found.text}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="rules" tabindex="0" role="region" aria-label={t.offerRules}>{found.text}</div>
  {/if}
{/snippet}

<!-- In a roll-off a die for everyone in it, and a line for those who aren't; before it, who wants the item. -->
{#snippet replies(offer: Offer)}
  {#if rolledOff(offer)}
    {@const others = offer.replies.filter((reply) => !inRollOff(reply))}
    <ul class="dice" class:many={offer.replies.length - others.length > 3}>
      {#each ownFirst(offer.replies.filter(inRollOff)) as reply (reply.player)}
        <li>
          <RollOffDie
            id={`${offer.id}/${offer.round}/${reply.player}`}
            roll={reply.roll}
            won={offer.winner === reply.player}
          />
          <b>{reply.player === player ? t.offerYou : reply.player}</b>
          {#if offer.state === 'rolling'}<small>{reply.roll === null ? replyText(offer, reply) : ''}</small>{/if}
        </li>
      {/each}
    </ul>
    {#if others.length}
      <ul class="others">
        {#each others as reply (reply.player)}
          <li>{reply.player === player ? t.offerYou : reply.player}: {replyText(offer, reply)}</li>
        {/each}
      </ul>
    {/if}
  {:else}
    <ul class="answers">
      {#each offer.replies as reply (reply.player)}
        <li>
          <b>{reply.player === player ? t.offerYou : reply.player}</b>
          <span class:want={reply.answer === 'want'}>{replyText(offer, reply)}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#snippet failed()}
  <p class="hint asking" role="status">{asking.now ? t.offerAsking : ''}</p>
  {#if failedText}<p class="problem" role="alert">{failedText}</p>{/if}
{/snippet}

{#if shown?.kind === 'answer'}
  {@const offer = shown.offer}
  <Modal
    title={offer.name}
    eyebrow={fill(t.offerBy, { gm: gmOf(offer) })}
    unasked
    loot={glowOf(offer)}
    onescape={() => laterRead(offer)}
    closeLabel={t.close}
  >
    {@render item(offer)}
    {@render lookedUp(offer)}
    <p class="hint">{fill(t.offerHint, { gm: gmOf(offer) })}</p>
    {@render failed()}
    {#snippet actions()}
      <button type="button" class="quiet" disabled={offers.busy} onclick={() => void offers.answer(offer.id, false)}>
        {t.offerPass}
      </button>
      <button type="button" class="primary" disabled={offers.busy} onclick={() => void offers.answer(offer.id, true)}>
        {t.offerWant}
      </button>
    {/snippet}
  </Modal>
{:else if shown?.kind === 'roll'}
  {@const offer = shown.offer}
  <Modal
    title={fill(t.offerRollTitle, { item: offer.name })}
    eyebrow={fill(t.offerBy, { gm: gmOf(offer) })}
    unasked
    loot={glowOf(offer)}
    onescape={() => later(offer)}
    closeLabel={t.close}
  >
    {@render item(offer)}
    {#if offer.round > 0}<p class="again" role="status">{fill(t.offerRollAgain, { round: offer.round + 1 })}</p>{/if}
    {@render replies(offer)}
    <p class="hint">{t.offerRollHint}</p>
    {@render failed()}
    {#snippet actions()}
      {@const rolled = replyOf(offer, player ?? '')?.roll !== null}
      <button type="button" class="primary" disabled={offers.busy || rolled} onclick={() => void offers.roll(offer.id)}>
        {rolled ? t.offerRolled : t.offerRoll}
      </button>
    {/snippet}
  </Modal>
{:else if shown?.kind === 'won' && wonOffer}
  {@const offer = wonOffer}
  {@const name = pendingName ?? (into?.name || t.unnamed)}
  <Modal
    title={fill(t.offerWonTitle, { item: offer.name })}
    eyebrow={fill(t.offerBy, { gm: gmOf(offer) })}
    unasked
    loot={glowOf(offer)}
    onescape={() => laterRead(offer)}
    closeLabel={t.close}
  >
    {@render item(offer)}
    {#if rolledOff(offer)}{@render replies(offer)}{/if}
    {@render lookedUp(offer)}
    {#if pendingName}
      <p class="hint">{fill(t.offerOnSheet, { name: pendingName })}</p>
    {:else if choice.list.length}
      <div class="into">
        <RadioList
          legend={t.offerInto}
          name="offer-into"
          options={choice.list.map((meta) => ({
            value: meta.id,
            title: meta.name || t.unnamed,
            line: [meta.classes, session.current?.meta.id === meta.id ? t.offerOpenNow : '']
              .filter(Boolean)
              .join(' · '),
          }))}
          value={into?.id}
          disabled={putting}
          onpick={(id) => (picked = id)}
        />
      </div>
      <p class="hint">
        {choice.inCampaign ? t.offerWonHint : fill(t.offerNotInCampaign, { campaign: campaignName(offer) })}
      </p>
    {:else}
      <p class="hint">{t.offerNoCharacters}</p>
    {/if}
    {#if !pendingName}
      <div class="more">
        <button type="button" class="link" disabled={putting || offers.busy} onclick={() => void haveIt(offer)}>
          {into ? fill(t.offerHasIt, { name }) : t.offerHaveIt}
        </button>
      </div>
    {/if}
    {#if resultText(name)}<p class="problem" role="alert">{resultText(name)}</p>{/if}
    {#if putting}
      <p class="hint" role="status">{t.offerPutting}</p>
    {:else}
      <p class="hint asking" role="status">{asking.now ? t.offerAsking : ''}</p>
    {/if}
    {#snippet actions()}
      <button type="button" class="quiet" disabled={putting} onclick={() => laterRead(offer)}>{t.offerLater}</button>
      {#if pendingName}
        <button type="button" class="primary" disabled={putting || offers.busy} onclick={() => void put(offer)}>
          {t.offerSendAgain}
        </button>
      {:else if into}
        <button type="button" class="primary" disabled={putting || offers.busy} onclick={() => void put(offer)}>
          {fill(t.offerPutIn, { name: into.name || t.unnamed })}
        </button>
      {/if}
    {/snippet}
  </Modal>
{:else if shown?.kind === 'decide'}
  {@const offer = shown.offer}
  {@const wants = wanting(offer)}
  {@const deciding = ['open', 'contested', 'rolling'].includes(offer.state)}
  <Modal
    title={offer.name}
    eyebrow={t.offerAnswers}
    unasked
    loot={glowOf(offer)}
    onescape={() => later(offer)}
    closeLabel={t.close}
  >
    {@render item(offer)}
    {@render replies(offer)}
    <p class="hint" role="status">
      {#if offer.state === 'open'}
        {fill(t.offerOpenHint, { answered: answered(offer), asked: offer.replies.length })}
      {:else if offer.state === 'contested'}
        {fill(t.offerDecideHint, { count: wants.length })}
      {:else if offer.state === 'rolling'}
        {t.offerRollingHint}
      {:else if offer.state === 'won'}
        {fill(t.offerStateWon, { name: offer.winner ?? '?' })}
      {:else if offer.state === 'taken'}
        {fill(t.offerStateTaken, { name: offer.winner ?? '' })}
      {:else if offer.state === 'lager'}
        {t.offerStateLager}
      {:else}
        {t.offerStateCancelled}
      {/if}
    </p>
    {#if offer.note}
      <!-- Below the answers: they are what this window is for. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="rules" tabindex="0" role="region" aria-label={t.offerRules}>{offer.note}</div>
    {/if}
    <!-- Once won too: the winner may never put it into a character. -->
    {#if deciding || offer.state === 'won'}
      <div class="more">
        <button
          type="button"
          class="link"
          disabled={offers.busy}
          onclick={() => void offers.decide(offer.id, { lager: true })}
        >
          {t.offerToLager}
        </button>
        <button
          type="button"
          class="link"
          disabled={offers.busy}
          onclick={() => void offers.decide(offer.id, { cancel: true })}
        >
          {t.offerTakeBack}
        </button>
      </div>
    {/if}
    {@render failed()}
    {#snippet actions()}
      {#if deciding}
        {#each offer.state === 'rolling' ? offer.replies.filter((reply) => reply.rolling) : wants as reply (reply.player)}
          <button
            type="button"
            disabled={offers.busy}
            onclick={() => void offers.decide(offer.id, { winner: reply.player })}
          >
            {fill(t.offerGiveTo, { name: reply.player })}
          </button>
        {/each}
        {#if offer.state !== 'rolling' && wants.length > 1}
          <button
            type="button"
            class="primary"
            disabled={offers.busy}
            onclick={() => void offers.decide(offer.id, { roll: true })}
          >
            {t.offerRollOff}
          </button>
        {/if}
      {:else}
        <button type="button" class="primary" onclick={() => later(offer)}>{t.close}</button>
      {/if}
    {/snippet}
  </Modal>
{:else if shown?.kind === 'result'}
  {@const offer = shown.offer}
  <Modal
    title={t.offerResultTitle}
    eyebrow={offer.name}
    unasked
    loot={glowOf(offer)}
    onescape={() => later(offer)}
    closeLabel={t.close}
  >
    {@render item(offer)}
    <p class="text">
      {offer.state === 'lager'
        ? fill(t.offerResultLager, { gm: gmOf(offer), item: offer.name })
        : fill(t.offerResultWon, { winner: offer.winner ?? '', item: offer.name })}
    </p>
    {#if rolledOff(offer)}{@render replies(offer)}{/if}
    {#snippet actions()}
      <button type="button" class="primary" onclick={() => later(offer)}>{t.close}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  /*
   * The text flows beside the drawing; in a roll-off the dice are what everyone looks at. No negative margin to lift it
   * towards the title: the window's body scrolls, so it cuts off what stands above it.
   */
  .picture {
    float: right;
    width: 8.5rem;
    height: 8.5rem;
    margin: 0 0 0.5rem 1rem;
  }

  .picture.small {
    width: 4.5rem;
    height: 4.5rem;
  }

  /* The characters to pick from take the whole width, below the drawing. */
  .into {
    clear: both;
    margin-top: 0.5rem;
  }

  /* A long "Requires Attunement by …" starts its own line under the rarity instead of breaking beside it. */
  .item {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.625rem;
    margin: -0.25rem 0 0.875rem;
  }

  .item b {
    color: var(--tone);
    font-size: 1.125rem;
    font-weight: 800;
  }

  .needs {
    color: var(--ink-muted);
  }

  /* Rules text can run to several paragraphs and a table: it scrolls on its own, so Want and Pass stay in view. */
  .rules {
    max-height: min(16rem, 40dvh);
    margin: 0 0 0.75rem;
    overflow-y: auto;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .hint + .rules {
    margin-top: 0.75rem;
  }

  .asking:empty {
    margin: 0;
  }

  .hint.first {
    margin-top: 0;
  }

  .text {
    margin: 0 0 0.75rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .hint {
    margin: 0.75rem 0 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .problem {
    margin: 0.75rem 0 0;
    color: var(--danger);
    font-weight: 700;
  }

  .again {
    margin: 0 0 0.5rem;
    font-weight: 700;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .answers li {
    padding: 0.375rem 0;
    color: var(--ink-muted);
  }

  .answers b {
    margin-right: 0.375rem;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .want {
    color: var(--tone);
    font-weight: 700;
  }

  .dice {
    --die: 7rem;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-evenly;
    gap: 0.5rem 1rem;
    clear: both;
    padding: 0.25rem 0;
  }

  .dice.many {
    --die: 5.5rem;
  }

  .dice li {
    display: grid;
    justify-items: center;
    gap: 0.125rem;
    min-width: 0;
    max-width: 9rem;
  }

  .dice li b {
    text-align: center;
    overflow-wrap: anywhere;
  }

  /* Its line stays when the number comes, so the window doesn't shrink under a finger. */
  .dice small {
    min-height: 1.25rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  .others {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1rem;
    margin: 0.25rem 0 0.75rem;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1rem;
    margin-top: 0.5rem;
  }

  .link {
    min-height: 44px;
    padding: 0;
  }

  @media (max-width: 499px) {
    .picture:not(.small) {
      width: 5.5rem;
      height: 5.5rem;
    }

    /* Beside the drawing, a rules text would have half a phone's width, down to its last line. */
    .rules {
      clear: both;
    }

    .dice {
      --die: 5.25rem;
    }

    .dice.many {
      --die: 4.5rem;
    }
  }
</style>
