<!--
  The game master's area: its own top bar and places, on the game master's device only. From the players'
  sheets only the characters' names come in here, with who plays them. A script of its own, loaded the first time the area opens (App.svelte), with the monsters that
  come with the app.
  Places: the session (the open campaign and its sessions), the fight, the encounters and the monsters.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Lang, Texts } from '../../i18n.ts';
  import type { OtherScript } from '../../session/types.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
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
  import { followFight } from '../../dm/fight-turns.svelte.ts';
  import { firstEveningOf } from '../../dm/first-evening.ts';
  import { ABOUT, dmHref, dmPlace, namesNoPlace, type DmPlace } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { dmTexts } from '../../dm/texts.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import { inUnits } from '../../dm/units.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { tabInk } from '../tab-ink.ts';
  import { tabPage } from '../tab-page.ts';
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
    /** The add-on scripts in this browser's characters, to take over here. */
    characterScripts?: () => Promise<OtherScript[]>;
    /** The app's own texts, for the parts this area shares with the sheet. */
    t: Texts;
  }

  let {
    place,
    lang,
    lager = null,
    offers = null,
    campaigns = null,
    turns = null,
    characterScripts = () => Promise.resolve([]),
    t,
  }: Props = $props();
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
  void dmItems.load();
  untrack(() => (dmItems.elsewhere = characterScripts));

  // Whether this is someone's first evening is asked once, before they add anything (first-evening.ts). What can't be read
  // says nothing about it.
  const known = $derived(encounters.ready && ownMonsters.ready);
  $effect(() => {
    if (!known || encounters.failed || ownMonsters.failed) return;
    untrack(() => {
      if (dmSettings.current.firstEvening !== null) return;
      const { campaigns, list, sessions, fight } = encounters;
      const held = { campaigns, encounters: list, sessions, fight, monsters: ownMonsters.list };
      dmSettings.set({ firstEvening: firstEveningOf(held) });
    });
  });
  /**
   * Someone new comes in by the start page's tile, which names no place: they start with the steps in the Session place,
   * not in a list of monsters. Until it is known who that is, nothing shows that would be swapped a moment later.
   */
  let arriving = $state(namesNoPlace(location.hash) && dmSettings.current.firstEvening !== 'done');
  $effect(() => {
    if (!arriving || !known) return;
    arriving = false;
    const first = untrack(() => dmSettings.current.firstEvening) === 'steps';
    // In place of the tile's address: Back leads to the start page. A tab tapped meanwhile wins.
    if (first && namesNoPlace(location.hash)) location.replace(dmHref({ place: 'session', session: null, part: null }));
  });
  const find = (id: string): Monster | undefined => monsters.find((m) => m.id === id);

  // Here and not in the fight screen: the turns another tab sends count also while this one shows its notes, and a fight
  // can end from every page. Forgotten before the page is drawn, so that this tab's own turn goes out only afterwards.
  $effect.pre(() => {
    if (encounters.fightsElsewhere) untrack(() => turns?.forget(encounters.fight ? encounters.fight.turnsAt : null));
  });
  untrack(() => {
    if (turns)
      followFight(
        turns,
        () => campaigns,
        () => place.place === 'fight',
      );
  });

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
  const onMonsters = $derived(
    !arriving && (place.place === 'monsters' || place.place === 'new' || place.place === 'edit'),
  );
  /** The area's places in the top bar; the one open is marked. */
  const tabs = $derived([
    { href: sessionTab, label: d.session, open: place.place === 'session' },
    { href: dmHref({ place: 'fight' }), label: d.fight, open: place.place === 'fight' },
    { href: dmHref({ place: 'encounters', id: null }), label: d.encounters, open: place.place === 'encounters' },
    {
      href: dmHref({ place: 'monsters', id: null }),
      label: d.monsters,
      open: onMonsters,
    },
  ]);
  /** Changing a monster is still the Monsters tab. */
  const openTab = $derived(onMonsters ? 'monsters' : place.place);
</script>

<svelte:document onvisibilitychange={askSync} />

<header class="top">
  <a class="back" href="#/">← {d.back}</a>
  <div class="who">
    <h1>{d.area}</h1>
    <p>{subtitle}</p>
  </div>
  <nav class="line-tabs tabs" aria-label={d.places} {@attach tabInk()}>
    {#each tabs as tab (tab.href)}
      <a href={tab.href} aria-current={tab.open ? 'page' : undefined}>{tab.label}</a>
    {/each}
  </nav>
</header>

<main class={['page dm-area', { wide: place.place === 'fight' }]} {@attach tabPage(() => ({ tab: openTab }))}>
  {#if encounters.failed && !onMonsters}
    <p class="failed" role="alert">{d.fightStorageFailed}</p>
  {/if}
  {#if arriving}
    <!-- A moment while the campaigns are read. -->
  {:else if place.place === 'session'}
    <SessionPage
      session={place.session}
      part={place.part}
      {find}
      {offers}
      {campaigns}
      syncHere={Boolean(lager?.available)}
      {d}
      {lang}
    />
  {:else if place.place === 'fight'}
    <FightScreen {monsters} {find} {lager} {offers} {campaigns} {turns} {d} {t} locale={lang} />
  {:else if place.place === 'encounters'}
    <EncountersPage {monsters} {find} picked={place.id} {lager} {offers} {campaigns} {d} {t} locale={lang} />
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
    <MonsterLibrary {monsters} picked={place.place === 'monsters' ? place.id : null} {d} {t} locale={lang} />
  {/if}
</main>

<style>
  /* Like a character's top bar (TopBar.svelte): the way back, where you are, and the area's places as its tabs. */
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.75rem;
    padding: 0 max(1rem, env(safe-area-inset-right), calc((100% - var(--page-max)) / 2 + 1rem)) 0
      max(1rem, env(safe-area-inset-left), calc((100% - var(--page-max)) / 2 + 1rem));
    border-bottom: 1px solid var(--line);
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

  /* The bar's own line runs under the tabs: as high as the bar, so the open one's line lies on it. */
  .tabs {
    align-self: stretch;
    margin-bottom: -1px;
    border-bottom: 0;
    /* A painted bar has its own letter colours: the page's accent would vanish on Campfire's dusk. */
    --tab-lit: var(--on-bar-link, var(--accent));
    /* The page's own hover ground is as pale as those letters: the word under the mouse was gone. */
    --hover: color-mix(in srgb, var(--on-bar, var(--ink)) 9%, transparent);
  }

  .tabs a {
    min-height: 3.5rem;
  }

  .tabs a:not([aria-current]) {
    color: var(--on-bar-muted, var(--ink-muted));
  }

  /* Phones: four places need the row to themselves, and closer together; the longest words still wrap at 320 px. */
  @media (width < 700px) {
    .who p {
      display: none;
    }

    .tabs {
      justify-content: space-between;
      width: 100%;
    }

    .tabs a {
      min-height: var(--tap);
      padding-inline: 0.5rem;
    }
  }

  /*
   * The scroll bar's room is always taken: a long page brought the bar and a short one took it away, and each time the
   * tabs and the right column moved sideways. Not with `scrollbar-gutter`, which leaves a bare strip beside a painted
   * top bar. Without any weight, so that an open window can still hold the page (Modal.svelte).
   */
  @media screen {
    :global(:where(html:has(main.dm-area))) {
      overflow-y: scroll;
    }
  }

  .failed {
    margin: 0 0 0.625rem;
    color: var(--danger);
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
