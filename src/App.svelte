<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, loadTexts, storeLanguage, type Lang, type Texts } from './i18n.ts';
  import { MPMB_PATREON } from './mpmb-links.ts';
  import { privacyUrl } from './privacy.ts';
  import PopUpLayer from './popups/PopUpLayer.svelte';
  import { Session } from './session.svelte.ts';
  import CharacterList from './views/CharacterList.svelte';
  import CharacterView from './views/CharacterView.svelte';
  import HomebrewWindow from './views/HomebrewWindow.svelte';
  import LookWindow from './views/LookWindow.svelte';
  import MadeBy from './views/MadeBy.svelte';
  import AboutWindow from './views/AboutWindow.svelte';
  import SettingsWindow from './views/SettingsWindow.svelte';
  import JoinWindow from './views/sync/JoinWindow.svelte';
  import OfferLayer from './views/offers/OfferLayer.svelte';
  import NewVersionBar from './views/NewVersionBar.svelte';
  import TurnBar from './views/turns/TurnBar.svelte';
  import { look } from './look.svelte.ts';
  import { guide } from './guide/guide.svelte.ts';
  import { sheetColor } from './look.ts';
  import { BUILD, SOURCE_URL, sourceUrl } from './version.ts';
  import { dmPlace, type DmPlace } from './dm/route.ts';
  import { inviteOf } from './sync/invite-link.ts';
  import { safeReload } from './reload.svelte.ts';
  import { leave } from './leave.svelte.ts';
  import { typing } from './typed.svelte.ts';

  // main.ts picks the language and loads its texts before the app starts; a switch loads the other one.
  const { startLang, startTexts }: { startLang: Lang; startTexts: Texts } = $props();
  // Read once: from here on the switch below decides.
  let lang: Lang = $state(untrack(() => startLang));
  let t: Texts = $state.raw(untrack(() => startTexts));
  const session = new Session(() => t);
  // A character the guide for new players is on for opens with MPMB's Changes reminders answered (engine/guided.ts).
  session.guidedFor = (id) => guide.of(id) !== null;
  session.removed = (id) => guide.forget(id);
  safeReload.asks(() => session.stored());
  const builtOn = $derived(
    BUILD.date &&
      new Date(`${BUILD.date}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }),
  );

  /**
   * With "Sheet colours" on, the open character's colour from its MPMB sheet replaces the accent (app.css,
   * #app[data-sheet]); on #app so popups and windows take it too. The start page keeps the theme's own.
   * Until the sheet is read, the list's note of the colour stands in, so the top bar doesn't change from plain to coloured.
   */
  const accent = $derived.by(() => {
    const open = session.current;
    if (!open || !look.current.sheetColors) return null;
    const field = open.fields['Color.Theme'];
    return field ? sheetColor(field.value) : (open.meta.color ?? null);
  });
  $effect(() => {
    const app = document.getElementById('app');
    if (!app) return;
    if (accent) app.dataset['sheet'] = accent;
    else delete app.dataset['sheet'];
  });

  $effect(() => {
    document.documentElement.lang = lang;
    document.title = dmAt
      ? `${t.dmLineTitle} · ${t.title}`
      : session.current?.meta.name
        ? `${session.current.meta.name} · ${t.title}`
        : t.tabTitle;
  });

  /** The tap that asked last: two quick taps on the switch end on the language of the second, whichever loads first. */
  let switching = 0;

  async function toggleLanguage() {
    const next: Lang = lang === 'de' ? 'en' : 'de';
    const tap = ++switching;
    let texts: Texts;
    try {
      texts = await loadTexts(next);
    } catch (error) {
      // Offline before the service worker kept the other language: the page stays in this one.
      console.warn('The texts for this language did not load:', error);
      return;
    }
    if (tap !== switching) return;
    t = texts;
    lang = next;
    storeLanguage(lang);
  }

  // The address says what is on screen, so a reload opens the same screen: "#/character/<id>", its
  // Build screen "…/build", the Build screen's Choices step at one feature's choice,
  // "…/build/choices/<feature name>" (from the play view's features), its "Armour & weapons" step,
  // "…/build/gear" (from the Combat tab), or its "Spells" step, "…/build/spells" (from the Spells tab).
  // "#/" and "" are the list. "#/character/abc/build/spells" passes, "#/character/abc/build/notes" doesn't.
  // Try it: https://regex101.com/?regex=%5E%23%5C%2Fcharacter%5C%2F%28%5B%5E%2F%5D%2B%29%28%5C%2Fbuild%28%3F%3A%5C%2Fchoices%5C%2F%28%5B%5E%2F%5D%2A%29%7C%5C%2F%28gear%7Cspells%29%29%3F%29%3F%24&testString=%23%2Fcharacter%2Fabc%2Fbuild%2Fspells
  // A feature's choice: https://regex101.com/?regex=%5E%23%5C%2Fcharacter%5C%2F%28%5B%5E%2F%5D%2B%29%28%5C%2Fbuild%28%3F%3A%5C%2Fchoices%5C%2F%28%5B%5E%2F%5D%2A%29%7C%5C%2F%28gear%7Cspells%29%29%3F%29%3F%24&testString=%23%2Fcharacter%2Fabc%2Fbuild%2Fchoices%2FFighting%2520Style
  const CHARACTER_ROUTE = /^#\/character\/([^/]+)(\/build(?:\/choices\/([^/]*)|\/(gear|spells))?)?$/;
  let rules = $state(false);
  let looks = $state(false);
  /** Phones: the one Settings window instead of the three buttons. */
  let settings = $state(false);
  /** The Settings button's gear (Feather's "settings" icon, MIT licence), drawn as a line. */
  const GEAR =
    'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z';
  /** The About window: thanks, credits and the source. */
  let about = $state(false);
  let missing = $state(false);
  let building = $state(false);
  /** The feature whose choice the Build screen opens at, or null for its first step. */
  let choiceOf = $state<string | null>(null);
  /** A Build step the address names other than Choices ("gear", "spells"), or null. */
  let stepOf = $state<'gear' | 'spells' | null>(null);

  /** The game master's area ("#/dm…"), or null: a place of its own, beside the characters. */
  let dmAt = $state<DmPlace | null>(null);

  /** "Your turn" shows: news of the app waits. */
  let turnShows = $state(false);

  /** The invite the address brought ('' for a link without its token), until the player joins or says not now. */
  let invite = $state<string | null>(null);

  /**
   * Counts the ways gone. Leaving a character waits for its save, and the player may go on meanwhile (Back, then
   * Forward): the page then belongs to the later way, and the earlier one stops.
   */
  let way = 0;

  async function route() {
    // The browser's Back while a box still has the focus: its text belongs to the place that is left here.
    typing.flush();
    if (leave.stops()) return;
    const mine = ++way;
    const brought = inviteOf(location.hash);
    if (brought !== null) {
      invite = brought;
      // Out of the address bar and the history at once: the link works once, and a reload or Back shouldn't
      // offer it again (or show it to whoever looks at the screen later).
      history.replaceState(null, '', '#/');
    }
    const dm = dmPlace(location.hash);
    if (dm) {
      if (session.current || session.opening) await session.close();
      if (mine !== way) return;
      missing = false;
      dmAt = dm;
      return;
    }
    dmAt = null;
    const match = CHARACTER_ROUTE.exec(location.hash);
    const id = match?.[1];
    building = Boolean(match?.[2]);
    choiceOf = match?.[3] === undefined ? null : decodeURIComponent(match[3]);
    stepOf = match?.[4] === 'gear' || match?.[4] === 'spells' ? match[4] : null;
    if (!id) {
      if (session.current || session.opening) await session.close();
      if (mine !== way) return;
      missing = false;
      return;
    }
    if (session.isOpen(id)) return;
    await session.close();
    if (mine !== way) return;
    const found = await session.open(decodeURIComponent(id));
    if (mine === way) missing = !found;
  }

  void session.start().then(route);

  /**
   * Shows a character from outside the list (a won hand-out goes into it): the address changes without a hashchange,
   * so the route runs once, here. True once it is open.
   */
  async function openCharacter(id: string): Promise<boolean> {
    if (session.isOpen(id)) return true;
    history.pushState(null, '', `#/character/${encodeURIComponent(id)}`);
    await route();
    return session.isOpen(id);
  }

  /**
   * The Build screen comes as a script of its own, loaded the first time it opens: it
   * isn't needed to play, and it kept the app's main script over the build's size warning. The service worker
   * stores that file with the rest, so it opens offline too, and a deploy keeps the previous build's files,
   * so a tab from before a deploy still finds it. A failed load is forgotten, so the next try loads again.
   */
  let buildView: ReturnType<typeof loadBuildView> | null = null;
  const loadBuildView = () => import('./views/build/BuildView.svelte');
  function buildViewModule() {
    buildView ??= loadBuildView().catch((err: unknown) => {
      buildView = null;
      throw err;
    });
    return buildView;
  }
  /** The game master's area, a script of its own like the Build screen: most players never open it. */
  let dmView: ReturnType<typeof loadDmView> | null = null;
  const loadDmView = () => import('./views/dm/DmView.svelte');
  function dmViewModule() {
    dmView ??= loadDmView().catch((err: unknown) => {
      dmView = null;
      throw err;
    });
    return dmView;
  }
  const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

  /**
   * An error nothing else caught, shown as a note instead of only in the console.
   * Chrome reports a ResizeObserver that needed a second pass as an error; it is harmless, so it is left out.
   */
  function uncaught(err: unknown) {
    const text = err instanceof Error ? err.message : String(err ?? '');
    if (!text || text.includes('ResizeObserver loop')) return;
    session.reportError(err);
  }

  /** The page is left (a reload, another address): the boxes on it are too. */
  function leavePage() {
    typing.flush();
    session.flush();
  }

  /**
   * Switching to another app (the iPad freezes the page then): saves what isn't saved. Not a number half typed: the
   * player may come back and type the rest.
   */
  function hidden() {
    if (document.visibilityState !== 'hidden') return;
    typing.save();
    session.flush();
  }
</script>

<svelte:window
  onhashchange={route}
  onpagehide={leavePage}
  onerror={(event) => uncaught(event instanceof ErrorEvent ? (event.error ?? event.message) : null)}
  onunhandledrejection={(event) => uncaught(event.reason)}
/>
<svelte:document onvisibilitychange={hidden} />

<TurnBar {session} bind:showing={turnShows} {t} />
<NewVersionBar wait={turnShows} {t} />

{#if dmAt}
  {#await dmViewModule() then { default: DmView }}
    <DmView
      place={dmAt}
      {lang}
      lager={session.lager}
      offers={session.offers}
      campaigns={session.campaigns}
      turns={session.turns}
      characterScripts={() => session.otherScripts()}
      {t}
    />
  {:catch err}
    <p class="load-failed" role="alert">
      {fill(t.unexpectedError, { reason: reasonOf(err) })}
      <button type="button" onclick={() => location.reload()}>{t.reload}</button>
    </p>
  {/await}
{:else if session.current}
  <!-- The play view brings its own top bar and uses the whole width; the language sits in its menu. -->
  {#if building}
    {#await buildViewModule() then { default: BuildView }}
      <BuildView {session} open={session.current} choice={choiceOf} at={stepOf} {toggleLanguage} {t} />
    {:catch err}
      <p class="load-failed" role="alert">
        {fill(t.unexpectedError, { reason: reasonOf(err) })}
        <button type="button" onclick={() => location.reload()}>{t.reload}</button>
      </p>
    {/await}
  {:else}
    <CharacterView {session} open={session.current} {toggleLanguage} {t} />
  {/if}
{:else}
  <header>
    <a class="brand" href="#/">{t.title}</a>
    <!-- Phones (below 700 px): one Settings button; the three below need two rows at 360 px. -->
    <button type="button" class="settings" aria-haspopup="dialog" onclick={() => (settings = true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d={GEAR} /></svg>
      {t.settingsTitle}
    </button>
    <span class="end">
      <button type="button" onclick={() => (rules = true)}>{t.homebrewTitle}</button>
      <button type="button" onclick={() => (looks = true)}>{t.lookTitle}</button>
      <button
        type="button"
        onclick={toggleLanguage}
        aria-label={t.switchLanguageLabel}
        lang={lang === 'de' ? 'en' : 'de'}
      >
        {t.switchLanguage}
      </button>
    </span>
  </header>
  {#if rules}
    <HomebrewWindow {session} onclose={() => (rules = false)} {t} />
  {/if}
  {#if settings}
    <SettingsWindow {session} {toggleLanguage} onclose={() => (settings = false)} {t} />
  {/if}
  {#if looks}
    <LookWindow onclose={() => (looks = false)} {session} {t} />
  {/if}
  {#if about}
    <AboutWindow onclose={() => (about = false)} {t} />
  {/if}
  {#if invite !== null}
    <JoinWindow {session} {invite} onclose={() => (invite = null)} {t} />
  {/if}

  <main>
    {#if missing}
      <p class="missing">{t.notFound}</p>
    {/if}
    <CharacterList {session} {t} />

    <section class="about" aria-labelledby="credits-title">
      <p class="status">{t.lead} {t.status}</p>
      <h2 id="credits-title">{t.creditsTitle}</h2>
      <p>{t.creditsMpmb}</p>
      <p>{t.creditsSrd}</p>
      <p class="links">
        <!-- The thanks to the first players live in the About window, also in the play view's sheet menu. -->
        <button type="button" class="link" onclick={() => (about = true)}>{t.aboutTitle}</button>
        <a href={SOURCE_URL}>{t.source}</a>
        <a href={MPMB_PATREON}>{t.supportMpmb}</a>
        <!-- Only when the build names a policy (src/privacy.ts). -->
        {#if privacyUrl(lang)}<a href={privacyUrl(lang)}>{t.privacy}</a>{/if}
        {#if BUILD.commit}
          <!-- Which version is online, linked to its exact source (GPL); also handy in bug reports. -->
          <a href={sourceUrl(BUILD.commit)}>{fill(t.version, { commit: BUILD.commit.slice(0, 7), date: builtOn })}</a>
        {/if}
      </p>
      <MadeBy {t} />
    </section>
  </main>
{/if}

<OfferLayer {session} {openCharacter} {t} />
<PopUpLayer popUps={session.popUps} {t} />

<style>
  /* Only when the Build screen's script didn't load (offline before it was ever stored, say). */
  .load-failed {
    max-width: var(--page-max);
    margin: 2rem auto;
    padding: 0 1rem;
  }

  .load-failed button {
    min-height: var(--tap);
    margin-inline-start: 0.5rem;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.5rem clamp(1rem, 4vw, 2rem);
    border-bottom: 1px solid var(--line);
    /* A theme may paint the bar (Campfire's sky); Purple leaves it on the page. */
    background: var(--bar, none);
    color: var(--on-bar, inherit);
    --button-ink: var(--on-bar, var(--ink));
  }

  .end {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .settings {
    display: none;
    align-items: center;
    gap: 0.5rem;
  }

  .settings svg {
    width: 1.25rem;
    height: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  @media (max-width: 699px) {
    .settings {
      display: inline-flex;
    }

    .end {
      display: none;
    }
  }
  .brand {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    font-family: var(--font-display, var(--font));
    font-variation-settings: 'CASL' 0.6;
    font-weight: 600;
    white-space: nowrap;
    color: inherit;
    text-decoration: none;
  }

  /* The start page's slabs go to the edges of the window; its other parts keep their own distance from them. */
  main {
    padding: clamp(1.25rem, 4vw, 2.5rem) 0 3rem;
  }

  .missing,
  .about {
    max-width: 74rem;
    margin: 0 auto;
    padding-inline: clamp(1rem, 4vw, 2rem);
  }

  .missing {
    margin-bottom: 1.25rem;
    color: var(--danger);
    font-weight: 700;
  }

  .about {
    margin-top: 3rem;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .about > * {
    max-width: 42rem;
  }

  .about h2 {
    font-weight: 700;
    font-size: 0.875rem;
    margin: 1.5rem 0 0.5rem;
  }

  .about p {
    margin: 0 0 0.5rem;
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1.5rem;
  }

  .links a,
  .links .link {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    color: var(--accent);
  }

  /* Opens a window but reads as one of the links beside it. */
  .links .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
