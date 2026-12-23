<!--
  The game master's area: its own top bar and places, on the game master's device only. From the players'
  sheets only the characters' names come in here, with who plays them. A script of its own, loaded the first time the area opens (App.svelte), with the monsters that
  come with the app.
  Places: the session (the open campaign and its sessions), the fight, the encounters and the monsters.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Lang } from '../../i18n.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import type { TurnStore } from '../../turns/turns.svelte.ts';
  import srdCreatures from '../../dm/data/srd-creatures.json';
  import { campaignName } from '../../dm/campaign.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { statBlockText } from '../../dm/parse.ts';
  import { ABOUT, dmHref, dmPlace, type DmPlace } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { dmTexts } from '../../dm/texts.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import { inUnits, type Units } from '../../dm/units.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import EncountersPage from './EncountersPage.svelte';
  import FightScreen from './FightScreen.svelte';
  import MonsterEditor from './MonsterEditor.svelte';
  import MonsterLibrary from './MonsterLibrary.svelte';
  import SessionPage from './SessionPage.svelte';

  interface Props {
    place: DmPlace;
    lang: Lang;
    /** The group's Lager (the app's one copy), for the fight's loot pile. */
    lager?: LagerStore | null;
    /** The hand-outs and the campaigns this game master leads, for handing out loot to the players. */
    offers?: OfferStore | null;
    campaigns?: CampaignList | null;
    /** "Your turn" on the players' devices. */
    turns?: TurnStore | null;
  }

  let { place, lang, lager = null, offers = null, campaigns = null, turns = null }: Props = $props();
  const d = $derived(dmTexts[lang]);

  /** The SRD's monsters, made into the app's own data by tools/make-srd-monsters.ts. */
  const srd = srdCreatures as Monster[];
  /** The game master's own first, then the SRD's: the list sorts by name either way. */
  const monsters = $derived([...ownMonsters.list, ...srd].sort((a, b) => a.name.localeCompare(b.name, lang)));

  // The own monsters are read when the area opens (and again when it opens another time: another tab may have
  // changed them).
  ownMonsters.load();
  encounters.load();
  monsterPictures.load();
  const find = (id: string): Monster | undefined => monsters.find((m) => m.id === id);

  /*
   * The characters from Sync: asked for when the area, one of its places or its tab comes up, not on a timer, and not
   * again within a few seconds of the last time.
   */
  const ASK_AGAIN_MS = 10_000;
  let asked = Number.NEGATIVE_INFINITY;
  function askSync() {
    if (!campaigns || document.visibilityState === 'hidden' || Date.now() - asked < ASK_AGAIN_MS) return;
    asked = Date.now();
    void campaigns.refresh();
  }
  $effect(() => {
    if (place.place === 'session' || place.place === 'encounters') untrack(askSync);
  });
  $effect(() => {
    const list = campaigns?.list;
    if (list) untrack(() => syncParty.take(list));
  });

  /** For a new or changed monster: the monster it starts from, its text and where Cancel goes. */
  const editing = $derived.by(() => {
    if (place.place !== 'new' && place.place !== 'edit') return null;
    const id = place.place === 'edit' ? place.id : place.from;
    const from = id ? monsters.find((m) => m.id === id) : undefined;
    const back = dmHref({ place: 'monsters', id: id ?? null });
    // An SRD monster is written in feet: a copy starts in the units the game master reads, since it stays as typed.
    const text = from ? statBlockText(from) : '';
    const start = from?.source === 'srd' ? inUnits(text, dmSettings.current.units, lang) : text;
    return {
      key: dmHref(place),
      id: place.place === 'edit' && from?.source === 'own' ? from.id : null,
      start,
      from: from?.source === 'own' ? from : null,
      pictureOf: from?.id ?? null,
      back,
      // Until the own monsters are read, one of them can't be found yet: wait rather than start empty.
      waiting: Boolean(id) && !from && !ownMonsters.ready,
      missing: place.place === 'edit' && from?.source !== 'own',
    };
  });
  const subtitle = $derived.by(() => {
    const campaign = encounters.campaign ? campaignName(encounters.campaign, d) : '';
    if (place.place === 'session') return campaign || d.session;
    if (place.place === 'fight') return encounters.fight?.name ?? d.fight;
    if (place.place === 'encounters') return [campaign, d.encounters].filter(Boolean).join(' · ');
    if (place.place === 'monsters') return d.monsters;
    return `${d.monsters} · ${place.place === 'edit' ? d.changeMonster : d.newMonster}`;
  });
  /**
   * The Session tab leads back to the page last open there, from the fight to the notes and back. A page of another
   * campaign, or one that is gone, isn't where the game master was: then to the page about the campaign.
   */
  const sessionTab = $derived.by(() => {
    const last = dmPlace(dmSettings.current.openPage ?? '');
    const campaign = encounters.campaign?.id;
    if (last?.place === 'session' && campaign) {
      const page =
        last.session === ABOUT
          ? encounters.about(campaign)
          : encounters.sessions.find((s) => s.id === last.session && s.campaignId === campaign);
      if (page && (!last.part || page.parts.some((p) => p.id === last.part))) return dmHref(last);
    }
    return dmHref({ place: 'session', session: null, part: null });
  });
  /** The area's places in the top bar; the one open is marked. */
  const tabs = $derived([
    { href: sessionTab, label: d.session, open: place.place === 'session' },
    { href: dmHref({ place: 'fight' }), label: d.fight, open: place.place === 'fight' },
    { href: dmHref({ place: 'encounters', id: null }), label: d.encounters, open: place.place === 'encounters' },
    {
      href: dmHref({ place: 'monsters', id: null }),
      label: d.monsters,
      open: place.place === 'monsters' || place.place === 'new' || place.place === 'edit',
    },
  ]);
  const onMonsters = $derived(place.place === 'monsters' || place.place === 'new' || place.place === 'edit');
  let ending = $state(false);
  async function endFight() {
    ending = false;
    // The players' bars go with the fight.
    const { on, campaign } = dmSettings.current.turns;
    if (turns && on && campaign !== null) void turns.end(campaign);
    await encounters.endFight();
  }
  /** The same words and order as a character's Sheet menu; metres stay the default here. */
  const unitChoices: { value: Units; label: 'imperial' | 'metric' }[] = [
    { value: 'ft', label: 'imperial' },
    { value: 'm', label: 'metric' },
  ];
</script>

<svelte:document onvisibilitychange={askSync} />

<header class="top">
  <a class="back" href="#/">← {d.back}</a>
  <div class="who">
    <h1>{d.area}</h1>
    <p>{subtitle}</p>
  </div>
  <nav class="tabs" aria-label={d.places}>
    {#each tabs as tab (tab.href)}
      <a href={tab.href} aria-current={tab.open ? 'page' : undefined}>{tab.label}</a>
    {/each}
  </nav>
  {#if onMonsters}
    <div class="units" role="group" aria-label={d.units}>
      <span class="units-label" aria-hidden="true">{d.units}</span>
      <div class="seg">
        {#each unitChoices as choice (choice.value)}
          <button
            type="button"
            aria-pressed={dmSettings.current.units === choice.value}
            onclick={() => dmSettings.set({ units: choice.value })}
          >
            {d[choice.label]}
          </button>
        {/each}
      </div>
    </div>
  {:else if place.place === 'fight' && encounters.fight}
    <div class="units" role="group" aria-label={d.blocks}>
      <span class="units-label" aria-hidden="true">{d.blocks}</span>
      <div class="seg">
        {#each ['one', 'all'] as const as choice (choice)}
          <button
            type="button"
            aria-pressed={dmSettings.current.blocks === choice}
            onclick={() => dmSettings.set({ blocks: choice })}
          >
            {choice === 'one' ? d.blocksOne : d.blocksAll}
          </button>
        {/each}
      </div>
    </div>
    <button type="button" class="quiet end" onclick={() => (ending = true)}>{d.endFight}</button>
  {/if}
</header>

{#if ending}
  <div class="ask" role="alert">
    <p>{d.endAsk}</p>
    <button type="button" class="danger" onclick={endFight}>{d.endYes}</button>
    <button type="button" onclick={() => (ending = false)}>{d.keep}</button>
  </div>
{/if}

<main class="page" class:wide={place.place === 'fight'}>
  {#if encounters.failed && !onMonsters}
    <p class="failed" role="alert">{d.fightStorageFailed}</p>
  {/if}
  {#if place.place === 'session'}
    <SessionPage session={place.session} part={place.part} {find} {campaigns} {d} {lang} />
  {:else if place.place === 'fight'}
    <FightScreen {find} {lager} {offers} {campaigns} {turns} {d} locale={lang} />
  {:else if place.place === 'encounters'}
    <EncountersPage {monsters} {find} picked={place.id} {d} locale={lang} />
  {:else if editing}
    {#if editing.waiting}
      <!-- A moment while the own monsters are read. -->
    {:else if editing.missing}
      <p class="missing">{d.noneFound} <a href={editing.back}>{d.monsters}</a></p>
    {:else}
      {#key editing.key}
        <MonsterEditor
          id={editing.id}
          start={editing.start}
          from={editing.from}
          pictureOf={editing.pictureOf}
          back={editing.back}
          {d}
          locale={lang}
        />
      {/key}
    {/if}
  {:else}
    <MonsterLibrary {monsters} picked={place.place === 'monsters' ? place.id : null} {d} locale={lang} />
  {/if}
</main>

<style>
  /* Like a character's top bar (TopBar.svelte): the way back, where you are, the area's own controls. */
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.375rem max(1rem, env(safe-area-inset-right), calc((100% - var(--page-max)) / 2 + 1rem)) 0.375rem
      max(1rem, env(safe-area-inset-left), calc((100% - var(--page-max)) / 2 + 1rem));
    border-bottom: var(--bar-edge, 1px solid var(--line));
    background: var(--bar, var(--surface));
    color: var(--on-bar, var(--ink));
  }

  .back {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    color: var(--on-bar-link, var(--accent));
    font-weight: 500;
    text-decoration: none;
  }

  .who {
    flex: 1;
    min-width: 10rem;
    line-height: 1.2;
  }

  h1 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 800;
  }

  .who p {
    margin: 0;
    color: var(--on-bar-muted, var(--ink-muted));
    font-size: 0.875rem;
  }

  /* The area's places: links that read as tabs; the one open carries the accent. */
  .tabs {
    display: flex;
    gap: 0.25rem;
  }

  .tabs a {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 0.875rem;
    border-radius: 0.5rem;
    color: var(--on-bar, var(--ink));
    font-weight: 700;
    text-decoration: none;
  }

  .tabs a:hover {
    background: var(--hover);
  }

  .tabs a[aria-current] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  /* Phones: four places need the row to themselves, and closer together; the longest words still wrap at 320 px. */
  @media (width < 700px) {
    .tabs {
      flex-wrap: wrap;
      gap: 0;
      width: 100%;
    }

    .tabs a {
      padding: 0 0.5rem;
    }
  }

  .end {
    color: var(--on-bar-muted, var(--ink-muted));
  }

  /* "End the fight?" under the top bar: what ends, and the two answers. */
  .ask {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem 0.75rem;
    padding: 0.5rem max(1rem, calc((100% - var(--page-max)) / 2 + 1rem));
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }

  .ask p {
    margin: 0;
    font-weight: 600;
  }

  .failed {
    margin: 0 0 0.625rem;
    color: var(--danger);
  }

  .units {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .units-label {
    color: var(--on-bar-muted, var(--ink-muted));
    font-size: 0.875rem;
  }

  /* Two buttons that read as one control; the one picked carries the accent. */
  .seg {
    display: flex;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    overflow: hidden;
  }

  .seg button {
    min-width: 4.5rem;
    border: 0;
    border-left: 1px solid var(--line);
    border-radius: 0;
    padding: 0 0.75rem;
    font-weight: 600;
  }

  .seg button:first-child {
    border-left: 0;
  }

  .seg button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 800;
  }

  .missing {
    margin: 1rem 0;
  }

  .missing a {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    color: var(--accent);
  }

  .page {
    max-width: var(--page-max);
    margin: 0 auto;
    padding: 0.625rem 1rem 2rem;
  }

  /* The fight uses a second screen's whole width: "All" puts blocks side by side. */
  .page.wide {
    max-width: none;
  }
</style>
