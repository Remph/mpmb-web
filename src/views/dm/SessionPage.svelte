<!--
  The Session place: which campaign is open (switch, add, load from a file) and its sessions on the left. On the right
  the page picked there: one about the campaign (its name, its party and notes) or a session, each cut into parts shown
  as tabs, one open at a time. The address names the page and the part. Every change is kept at once, a text a moment
  after the last key (typed.svelte.ts).
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { counted, fill, type Lang } from '../../i18n.ts';
  import { campaignName, type DmCampaign } from '../../dm/campaign.ts';
  import { canStart } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { isFree } from '../../dm/loot.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { ABOUT, dmHref } from '../../dm/route.ts';
  import { dayText, isAbout, movedPart, newPart, plannedCount, withoutPart, type DmSession } from '../../dm/session.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { localDay } from '../../local-day.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import { savesTyped, typing } from '../../typed.svelte.ts';
  import { tabInk } from '../tab-ink.ts';
  import { tabPage } from '../tab-page.ts';
  import { addEncounter } from './add-encounter.ts';
  import CampaignFile from './CampaignFile.svelte';
  import FirstSteps from './FirstSteps.svelte';
  import { lootText } from './loot-text.ts';
  import PartyPart from './PartyPart.svelte';
  import SessionPart from './SessionPart.svelte';

  interface Props {
    /** The session in the address, ABOUT or null for the page about the campaign, and the part. */
    session: string | null;
    part: string | null;
    find: (id: string) => Monster | undefined;
    /** The sync service's campaigns, for the party's characters. */
    campaigns?: CampaignList | null;
    /** Whether this copy of the app has a sync service, also before there is a code for it. */
    syncHere?: boolean;
    /** Which loot is handed out, for a fight started from here in place of another. */
    offers?: OfferStore | null;
    d: DmTexts;
    lang: Lang;
  }

  let {
    session: sessionId,
    part: partId,
    find,
    campaigns = null,
    syncHere = false,
    offers = null,
    d,
    lang,
  }: Props = $props();

  /** So many sessions are listed before "Show all": on an upright iPad the list stands over the page. */
  const LISTED = 5;

  /** An address can name a session of another campaign (Back after a switch, a bookmark): that one opens with it. */
  const home = $derived(encounters.sessions.find((s) => s.id === sessionId)?.campaignId);
  $effect(() => {
    const id = home;
    if (id) untrack(() => encounters.campaign?.id !== id && encounters.open(id));
  });

  const campaign = $derived(encounters.campaign);
  const sessions = $derived(campaign ? encounters.sessionsOf(campaign.id) : []);
  /** The page shown; an address whose session is gone shows the one about the campaign. */
  const page = $derived(sessions.find((s) => s.id === sessionId) ?? (campaign && encounters.about(campaign.id)));
  const onAbout = $derived(!page || isAbout(page));
  /** The part shown: the one in the address, else a session's first. The page about the campaign has the party first. */
  const part = $derived(page?.parts.find((p) => p.id === partId) ?? (onAbout ? undefined : page?.parts[0]));

  const pageRef = (of: DmSession | undefined) => (of && !isAbout(of) ? of.id : null);
  const hrefOf = (of: DmSession | undefined, partOf: string | null = null) =>
    dmHref({ place: 'session', session: pageRef(of) ?? (partOf ? ABOUT : null), part: partOf });

  // The Session tab leads back here (DmView.svelte).
  const here = $derived(encounters.ready ? hrefOf(page, part?.id ?? null) : null);
  $effect(() => {
    const href = here;
    if (href) untrack(() => dmSettings.current.openPage !== href && dmSettings.set({ openPage: href }));
  });

  /** The campaign or session asked about before it is deleted. */
  let deleting: string | null = $state(null);
  /** The session whose title and day are being changed. */
  let changing: string | null = $state(null);
  /** The part whose text box is open, and the one just added. */
  let editing: string | null = $state(null);
  let fresh: string | null = $state(null);
  // Another page or part opens to be read, also the one that was being written, or asked about, when it was left.
  const at = $derived(`${page?.id} ${part?.id}`);
  $effect(() => {
    void at;
    untrack(() => {
      if (editing !== part?.id) editing = null;
      if (changing !== page?.id) changing = null;
      deleting = null;
    });
  });
  let all = $state(false);
  let nameBox: HTMLInputElement | undefined = $state();
  let titleBox: HTMLInputElement | undefined = $state();
  let changeButton: HTMLButtonElement | undefined = $state();

  const today = localDay();
  const listed = $derived(
    all || sessions.findIndex((s) => s.id === page?.id) >= LISTED ? sessions : sessions.slice(0, LISTED),
  );
  const encounterCount = (of: DmSession) => plannedCount(of, encounters.of(of.campaignId));
  const lineOf = (of: DmSession, one: string, many: string) => {
    const count = encounterCount(of);
    return [dayText(of.date, lang, d, today), count ? counted(one, many, count) : ''].filter(Boolean).join(' · ');
  };
  const aboutLine = $derived(
    [d.partyTab, ...(campaign ? encounters.about(campaign.id).parts.map((p) => p.title) : [])].join(', '),
  );

  /*
   * A tap on a button or the select leaves the cursor in the box on an iPad. A text still waiting there is saved before
   * anything else changes: saved as its box goes away, it would write the list from before the change back.
   */
  function settle() {
    typing.flush();
    deleting = null;
  }

  function goTo(of: DmSession | undefined, partOf: string | null = null) {
    location.hash = hrefOf(of, partOf);
  }

  function show(id: string) {
    settle();
    encounters.open(id);
    goTo(undefined);
  }

  /** A new campaign opens with its name ready to be typed over. */
  async function createCampaign() {
    settle();
    void encounters.addCampaign(d.newCampaign);
    goTo(undefined);
    // The page about the campaign may only be drawn once the new address is read.
    await tick();
    pending = 'name';
  }
  /** Which box takes the focus once it is drawn. */
  let pending: 'name' | 'title' | 'party' | null = $state(null);
  $effect(() => {
    if (pending === 'party' && partyPart) {
      pending = null;
      void partyPart.nameParty();
    }
    const box = pending === 'name' ? nameBox : pending === 'title' ? titleBox : undefined;
    if (!box) return;
    const typedOver = pending === 'name';
    pending = null;
    // Once the box has its text (savesTyped): written after the selection, it would drop it.
    void tick().then(() => {
      box.focus();
      // A session's title goes on ("Session 4: …"), a campaign's is typed over.
      box.setSelectionRange(typedOver ? 0 : box.value.length, box.value.length);
    });
  });

  /** The steps of a first evening, on the page someone new comes to. */
  const firstSteps = $derived(dmSettings.current.firstEvening === 'steps' && onAbout);
  const prepared = $derived(campaign ? encounters.of(campaign.id) : []);
  /** The encounter the steps speak of: the newest that a fight can start from, else the newest. */
  const ready = $derived(prepared.find((e) => canStart(e, find)));
  let partyPart: PartyPart | undefined = $state();
  async function nameParty() {
    settle();
    if (part) {
      goTo(undefined);
      pending = 'party';
    } else void partyPart?.nameParty();
  }

  function createSession() {
    settle();
    const made = encounters.addSession(fill(d.newSession, { number: sessions.length + 1 }), d.notes);
    changing = made.id;
    goTo(made);
    pending = 'title';
  }

  function createPart() {
    if (!page) return;
    settle();
    const made = newPart(d.newPart);
    void encounters.changeSession(page.id, (now) => ({ ...now, parts: [...now.parts, made] }));
    editing = made.id;
    fresh = made.id;
    goTo(page, made.id);
  }

  /** The part beside the deleted one opens. */
  function removePart(id: string) {
    if (!page) return;
    settle();
    const at = page.parts.findIndex((p) => p.id === id);
    const next = page.parts[at + 1] ?? page.parts[at - 1];
    editing = null;
    void encounters.changeSession(page.id, (now) => withoutPart(now, id));
    goTo(page, next?.id ?? null);
  }

  async function finishTitle() {
    settle();
    changing = null;
    await tick();
    changeButton?.focus();
  }

  function removeSession(id: string) {
    settle();
    changing = null;
    void encounters.removeSession(id);
    goTo(undefined);
  }

  /** What goes with a campaign; nothing to name for an empty one. */
  function askFor(asked: DmCampaign): string {
    const name = campaignName(asked, d);
    const party = syncParty.names(asked);
    const count = encounters.of(asked.id).length;
    const written = encounters.sessionsOf(asked.id).length;
    const what = [
      ...(party.length ? [fill(d.loadedParty, { names: party.join(', ') })] : []),
      ...(encounters.about(asked.id).parts.length ? [d.aboutNotes] : []),
      ...(written ? [counted(d.sessionOne, d.sessionMany, written)] : []),
      ...(count ? [counted(d.loadedEncounterOne, d.loadedEncounterMany, count)] : []),
    ];
    const ask = what.length ? fill(d.deleteCampaignAsk, { name, what: what.join(', ') }) : fill(d.deleteAsk, { name });
    const loot = encounters.of(asked.id).flatMap((e) => e.left.filter((row) => isFree(row, offers)));
    if (!loot.length) return ask;
    return `${ask} ${fill(d.leftLoot, { items: loot.map((row) => lootText(row, d)).join(', ') })}`;
  }

  function removeCampaign(id: string) {
    settle();
    void encounters.removeCampaign(id);
  }
</script>

{#snippet pageLink(of: DmSession | undefined, title: string, line: string)}
  <li>
    <a href={hrefOf(of)} aria-current={(of ? of.id === page?.id : onAbout) ? 'page' : undefined}>
      <b>{title}</b>
      {#if line}<small>{line}</small>{/if}
    </a>
  </li>
{/snippet}

{#if campaign && page}
  <div class={['session', { first: firstSteps }]}>
    {#if firstSteps}
      <div class="steps">
        <FirstSteps
          party={syncParty.names(campaign)}
          encounter={ready ?? prepared[0]}
          ready={Boolean(ready)}
          fight={encounters.fight}
          {syncHere}
          onname={nameParty}
          onencounter={() => addEncounter(d.untitled)}
          {d}
        />
      </div>
    {/if}
    <section class="panel side">
      <div class="head">
        <label for="dm-campaign">{d.campaign}</label>
        <button type="button" class="plus" onclick={createCampaign}>{d.addCampaign}</button>
      </div>
      <select id="dm-campaign" value={campaign.id} onchange={(event) => show(event.currentTarget.value)}>
        {#each encounters.campaigns as one (one.id)}
          <option value={one.id}>{campaignName(one, d)}</option>
        {/each}
      </select>

      <div class="head sessions">
        <h2 id="dm-sessions">{d.sessions}</h2>
        <button type="button" class="plus" onclick={createSession}>{d.addSession}</button>
      </div>
      <ul class="list" aria-labelledby="dm-sessions">
        {@render pageLink(undefined, d.aboutCampaign, aboutLine)}
        {#each listed as one (one.id)}
          {@render pageLink(
            one,
            one.title || d.unnamedSession,
            lineOf(one, d.loadedEncounterOne, d.loadedEncounterMany),
          )}
        {/each}
      </ul>
      {#if listed.length < sessions.length}
        <button type="button" class="plus" onclick={() => (all = true)}>
          {fill(d.allSessions, { count: sessions.length })}
        </button>
      {/if}

      <!-- Not beside the first evening's steps, which have the filled button. -->
      <CampaignFile {d} locale={lang} remind={!firstSteps} />
    </section>

    <!-- Drawn afresh for another page and after a file: a text half typed belongs to the page it was typed in. -->
    {#key `${page.id}:${encounters.loads}`}
      {const id = $derived(page.id)}
      {const campaignId = $derived(campaign.id)}
      <div class="main">
        <section class="panel title">
          {#if onAbout}
            <h2>{d.aboutCampaign}</h2>
            <label>
              <span>{d.name}</span>
              <input
                class="big"
                bind:this={nameBox}
                autocomplete="off"
                spellcheck="false"
                placeholder={d.unnamedCampaign}
                {@attach savesTyped(
                  () => encounters.campaigns.find((c) => c.id === campaignId)?.name ?? '',
                  (text) => void encounters.changeCampaign(campaignId, (now) => ({ ...now, name: text.trim() })),
                  true,
                )}
              />
            </label>
          {:else if changing === id}
            <div class="fields">
              <label class="grow">
                <span>{d.sessionTitle}</span>
                <input
                  class="big"
                  bind:this={titleBox}
                  autocomplete="off"
                  {@attach savesTyped(
                    () => encounters.sessions.find((s) => s.id === id)?.title ?? '',
                    (text) => void encounters.changeSession(id, (now) => ({ ...now, title: text.trim() })),
                    true,
                  )}
                />
              </label>
              <label>
                <span>{d.sessionDate}</span>
                <input
                  type="date"
                  value={page.date}
                  onchange={(event) => {
                    const date = event.currentTarget.value;
                    void encounters.changeSession(id, (now) => ({ ...now, date }));
                  }}
                />
              </label>
              <button type="button" class="primary" onclick={finishTitle}>{d.done}</button>
            </div>
            <div class="foot">
              {#if deleting === id}
                <p role="alert">
                  {fill(encounterCount(page) ? d.deletePageKeeps : d.deletePageAsk, {
                    name: page.title || d.unnamedSession,
                  })}
                </p>
                <button type="button" class="danger" onclick={() => removeSession(id)}>{d.delete}</button>
                <button type="button" onclick={() => (deleting = null)}>{d.keep}</button>
              {:else}
                <button type="button" class="quiet" onclick={() => (deleting = id)}>{d.deleteSession}</button>
              {/if}
            </div>
          {:else}
            {const line = $derived(lineOf(page, d.plannedOne, d.plannedMany))}
            <div class="head">
              <div class="named">
                <h2 class="big">{page.title || d.unnamedSession}</h2>
                {#if line}<p>{line}</p>{/if}
              </div>
              <button type="button" bind:this={changeButton} onclick={() => ((changing = id), (pending = 'title'))}>
                {d.changeSession}
              </button>
            </div>
          {/if}
        </section>

        <nav class="line-tabs" aria-label={d.parts} {@attach tabInk()}>
          {#if onAbout}<a href={hrefOf(page)} aria-current={part ? undefined : 'page'}>{d.partyTab}</a>{/if}
          {#each page.parts as one (one.id)}
            <a href={hrefOf(page, one.id)} aria-current={part?.id === one.id ? 'page' : undefined}>
              {one.title || d.newPart}
            </a>
          {/each}
          <button type="button" class="plus" onclick={createPart}>{d.addPart}</button>
        </nav>

        <div class="part" {@attach tabPage(() => ({ tab: part?.id ?? '' }))}>
          {#if part}
            {#key part.id}
              {const shown = $derived(part.id)}
              <SessionPart
                pageId={id}
                {part}
                first={page.parts[0]?.id === shown}
                last={page.parts.at(-1)?.id === shown}
                {campaign}
                editing={editing === shown}
                fresh={fresh === shown}
                {find}
                {offers}
                {d}
                onedit={(on) => {
                  editing = on ? shown : null;
                  fresh = null;
                }}
                onmove={(by) => void encounters.changeSession(id, (now) => movedPart(now, shown, by))}
                ondelete={() => removePart(shown)}
              />
            {/key}
          {:else if onAbout}
            <PartyPart bind:this={partyPart} {campaign} {campaigns} {syncHere} {d} />
            <div class="foot">
              {#if deleting === campaignId}
                <p role="alert">{askFor(campaign)}</p>
                <button type="button" class="danger" onclick={() => removeCampaign(campaignId)}>{d.delete}</button>
                <button type="button" onclick={() => (deleting = null)}>{d.keep}</button>
              {:else}
                <button type="button" class="quiet" onclick={() => (deleting = campaignId)}>{d.deleteCampaign}</button>
              {/if}
            </div>
          {:else}
            <p class="panel hint">{d.noParts}</p>
          {/if}
        </div>
      </div>
    {/key}
  </div>
{/if}

<style>
  .session {
    display: grid;
    grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  /* The steps over the page, beside the list; what the list is longer than both goes under the page. */
  @media (width >= 1000px) {
    .first {
      grid-template-rows: auto 1fr;
    }

    .first > .side {
      grid-row: 1 / span 2;
      grid-column: 1;
    }

    .first > .steps,
    .first > .main {
      grid-column: 2;
    }
  }

  .steps {
    min-width: 0;
  }

  .main,
  .part {
    display: grid;
    gap: 0.625rem;
    min-width: 0;
  }

  .panel {
    min-width: 0;
    margin: 0;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .sessions {
    margin-top: 0.75rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  .title > h2 {
    margin-bottom: 0.375rem;
  }

  .big {
    font-size: 1.375rem;
    font-weight: 800;
  }

  h2.big {
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .named {
    min-width: 0;
  }

  .named p {
    margin: 0.125rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .head label,
  .title label span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .title label {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
  }

  .fields {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem;
  }

  .grow {
    flex: 1 1 16rem;
  }

  select,
  input {
    width: 100%;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  input.big {
    font-size: 1.375rem;
    font-weight: 800;
  }

  .list {
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
  }

  .list li {
    min-width: 0;
  }

  .list a {
    display: grid;
    min-height: 3.25rem;
    align-content: center;
    padding: 0.375rem 0.5rem;
    border-radius: 0.5rem;
    color: inherit;
    line-height: 1.3;
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  .list a:hover {
    background: var(--hover);
  }

  .list a[aria-current] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .list small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hint {
    color: var(--ink-muted);
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .title .foot {
    margin-top: 0.375rem;
  }

  .foot p {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  /* Upright iPads: the campaign and its sessions over the page, two sessions in a row. */
  @media (width < 1000px) {
    .session {
      grid-template-columns: minmax(0, 1fr);
    }

    .list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (width < 600px) {
    .list {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
