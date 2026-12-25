<!--
  The start page: the characters in this browser as a line-up of slanted slabs, the one played last bigger than the
  others, then importing PDFs, the game master's area and backups.
-->
<script lang="ts">
  import { BREAKPOINTS } from '../breakpoints.ts';
  import { guide } from '../guide/guide.svelte.ts';
  import { SHEET_ID } from '../engine/sheet-id.ts';
  import type { Texts } from '../i18n.ts';
  import { fill } from '../i18n.ts';
  import { MPMB_DOWNLOAD, MPMB_PATREON } from '../mpmb-links.ts';
  import type { Session } from '../session.svelte.ts';
  import { look } from '../look.svelte.ts';
  import { slabRows } from '../start/rows.ts';
  import { dueForBackup, isSafari } from '../store/backup-reminder.ts';
  import Notes from './Notes.svelte';
  import CharacterSlab from './start/CharacterSlab.svelte';
  import CharacterWindow from './start/CharacterWindow.svelte';
  import Emblem from './start/Emblem.svelte';
  import SmallSlab from './start/SmallSlab.svelte';
  import { mock } from '../start/mock.svelte.ts';
  import SyncLine from './sync/SyncLine.svelte';

  interface Props {
    session: Session;
    t: Texts;
  }

  let { session, t }: Props = $props();
  let pdfInput: HTMLInputElement | undefined = $state();
  let backupInput: HTMLInputElement | undefined = $state();
  const importing = $derived(session.notes.some((n) => n.kind === 'busy'));
  /** No character in this browser yet: the page leads to New character instead of Import. */
  const empty = $derived(session.listed && session.characters.length === 0);

  /** More names than this, and the reminder gives a count instead. */
  const MAX_NAMES = 3;
  /** The characters with changes no backup holds yet. */
  // Synced characters are safe from a cleared browser, the reminder's reason: only the others count.
  const due = $derived(dueForBackup(session.characters.filter((c) => session.sync.mark(c) !== 'synced')));
  const dueText = $derived.by(() => {
    if (due.length > MAX_NAMES) return fill(t.backupDueCount, { count: due.length });
    const names = new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(
      due.map((meta) => meta.name || t.unnamed),
    );
    return fill(due.length === 1 ? t.backupDueNamesOne : t.backupDueNames, { names });
  });
  const safari = isSafari(navigator.userAgent);

  /** As wide as the slabs get (.rows below), and the first guess of their width: the page's own is measured. */
  const ROWS_MAX = 1312;
  let width = $state(Math.min(window.innerWidth, ROWS_MAX));
  const big = $derived(look.current.lastPlayedBig);
  const rows = $derived(slabRows(session.characters, width, big, small));
  const small = $derived(mock.small ? mock.look : undefined);
  /** On phones the slabs lie below each other (the media queries' own width, src/breakpoints.ts). */
  const stacked = $derived(width < BREAKPOINTS.phone);
  /** A slab's width in px: its share of the row, where the big one has two. */
  const slabWidth = (row: number, index: number): number => {
    if (stacked) return width;
    const isBig = big && row === 0;
    const shares = (rows[row]?.length ?? 1) + Number(isBig);
    return Math.round((width / shares) * (isBig && index === 0 ? 2 : 1));
  };

  /** The character whose "•••" window is open. */
  let moreOf = $state<string | null>(null);
  const shownMore = $derived(session.characters.find((c) => c.id === moreOf));

  async function pickedPdfs(input: HTMLInputElement) {
    const files = [...(input.files ?? [])];
    // Cleared, so that picking the same file again imports it again.
    input.value = '';
    if (files.length) await session.importPdfs(files);
  }

  let creating = $state(false);

  /** The character whose card was tapped, until its sheet shows: with sync on, that can take a few seconds. */
  const openingName = $derived.by(() => {
    const meta = session.characters.find((c) => c.id === session.opening);
    return meta ? meta.name || t.unnamed : null;
  });

  /**
   * A blank character, straight onto its Build screen. The first one on this device asks whether the player
   * wants the guide for new players; the answer is kept, and later ones follow it. An import
   * never asks.
   */
  async function newCharacter() {
    creating = true;
    try {
      if (!guide.store.asked) {
        const answer = await session.popUps.choose({
          title: t.guideAskTitle,
          message: t.guideAskBody,
          hint: t.guideAskSmall,
          buttons: [
            { value: 'no', label: t.guideAskNo },
            { value: 'yes', label: t.guideAskYes, primary: true },
          ],
          cancel: 'cancel',
        });
        // Escape: no character, and the question comes again next time.
        if (answer === 'cancel') return;
        guide.answer(answer === 'yes');
      }
      const guided = guide.store.next;
      const list = location.hash;
      const id = await session.create(guided);
      if (id && guided) guide.start(id);
      // Another character tapped while this one was being made: the player is on the way there.
      if (id && location.hash === list) location.hash = `#/character/${encodeURIComponent(id)}/build`;
    } finally {
      creating = false;
    }
  }

  async function pickedBackup(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) await session.restore(file);
  }
</script>

<div class="page top">
  <div>
    <h1 class={{ unread: !session.listed }}>{empty && !importing ? t.noCharacters : t.startTitle}</h1>
    {#if empty}<p class="how">{t.noCharactersHow}</p>{/if}
    <!-- MPMB's conditions for this site: say plainly, at the top, that it is not MPMB's, and point people to the
         official sheet (see mpmb-links.ts). -->
    <p class="fan">
      {t.notAffiliated}
      <a href={MPMB_DOWNLOAD} target="_blank" rel="noopener" aria-label={t.getPdfLabel}>{t.getPdf}</a>
      {t.getPdfOr} <a href={MPMB_PATREON} target="_blank" rel="noopener">{t.getPdfPatreon}</a>.
    </p>
  </div>
  {#if !session.storageError}
    <SyncLine {session} {t} />
  {/if}
</div>

<div class="page">
  <Notes notes={session.notes} />

  {#if !session.client.answersPopUps}
    <!-- Without the page's isolation headers MPMB's questions can't wait for an answer:
         said here too, so a check on a new device (the iPad) sees it at once. -->
    <p class="warning">{t.notIsolated}</p>
  {/if}

  {#if due.length}
    <div class="reminder" role="status">
      <p><strong>{dueText}</strong> {t.backupDueWhy}{safari ? ` ${t.backupDueSafari}` : ''}</p>
      <button type="button" onclick={() => session.backUp()}>{t.backUpAll}</button>
    </div>
  {/if}

  {#if session.storageError}
    <Notes notes={[{ id: 0, kind: 'error', text: fill(t.storageFailed, { reason: session.storageError }) }]} />
  {/if}

  <!-- Always here: a live region that comes with its text is often not read out. -->
  <p class="sr-only" role="status">
    {openingName === null ? '' : fill(t.cardOpeningName, { name: openingName })}
  </p>
</div>

{#if mock.place === 'page' && session.characters.length}
  <div class="size-line">
    <span id="size-name">{t.locale.startsWith('de') ? 'Kacheln' : 'Tiles'}</span>
    <span class="sizes" role="group" aria-labelledby="size-name">
      <button type="button" aria-pressed={!mock.small} onclick={() => (mock.small = false)}>{t.locale.startsWith('de') ? 'Groß' : 'Big'}</button>
      <button type="button" aria-pressed={mock.small} onclick={() => (mock.small = true)}>{t.locale.startsWith('de') ? 'Klein' : 'Small'}</button>
    </span>
  </div>
{/if}
<div class={['rows', small && `small-${small}`, { many: rows.length > 1, unread: !session.listed }]} bind:clientWidth={width}>
  {#if rows.length}
    <div class="characters" role="list">
      {#each rows as row, r (r)}
        <div class="row" role="presentation">
          {#each row as character, i (character.id)}
            {#if small}
              <SmallSlab {session} {character} big={big && r === 0 && i === 0} variant={small} onmore={() => (moreOf = character.id)} {t} />
            {:else}
            <CharacterSlab
              {session}
              {character}
              big={big && r === 0 && i === 0}
              width={slabWidth(r, i)}
              {stacked}
              onmore={() => (moreOf = character.id)}
              {t}
            />
            {/if}
          {/each}
        </div>
      {/each}
    </div>
  {/if}

  <div class="low">
    <section class="new" aria-labelledby="new-title">
      <h2 id="new-title">{empty ? t.startNewFirst : t.startNew}</h2>
      <!--
        While no character exists, making one is the main action: a newcomer without MPMB's PDF needs none. Once there
        are characters, importing leads again.
      -->
      <div class="buttons">
        {#if empty}
          <button type="button" class="primary" disabled={importing || creating} onclick={newCharacter}>
            {t.newCharacter}
          </button>
          <button type="button" disabled={importing} onclick={() => pdfInput?.click()}>{t.importPdf}</button>
        {:else}
          <button type="button" class="primary" disabled={importing} onclick={() => pdfInput?.click()}>
            {t.importPdf}
          </button>
          <button type="button" disabled={importing || creating} onclick={newCharacter}>{t.newCharacter}</button>
        {/if}
      </div>
      <p>{fill(t.importHint, { version: SHEET_ID.version })}</p>
      <input
        bind:this={pdfInput}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        hidden
        onchange={(e) => pickedPdfs(e.currentTarget)}
      />
    </section>
    <!-- The game master's area, for whoever leads the game. -->
    <a class="dm" href="#/dm">
      <span class="dragon"><Emblem emblem="dm" /></span>
      <span class="dm-text"><b>{t.dmLineTitle}</b><span>{t.dmLineText}</span></span>
    </a>
  </div>
</div>

<section class="page backups">
  <p>{session.sync.on ? t.storedSynced : t.storedHere}</p>
  <div class="buttons">
    <button type="button" class="flush" disabled={!session.characters.length} onclick={() => session.backUp()}>
      {t.backUpAll}
    </button>
    <button type="button" onclick={() => backupInput?.click()}>{t.restore}</button>
    <input
      bind:this={backupInput}
      type="file"
      accept=".json,application/json"
      hidden
      onchange={(e) => pickedBackup(e.currentTarget)}
    />
  </div>
</section>

{#if shownMore}
  <CharacterWindow {session} character={shownMore} onclose={() => (moreOf = null)} {t} />
{/if}

<style>
  .page {
    max-width: 74rem;
    margin-inline: auto;
    padding-inline: clamp(1rem, 4vw, 2rem);
  }

  .top {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  /* Beside each other only where the heading keeps one line. */
  @media (min-width: 900px) {
    .top {
      grid-template-columns: minmax(0, 1fr) minmax(19rem, 27rem);
      gap: 2rem;
      align-items: center;
    }
  }

  h1,
  h2,
  .dm b {
    margin: 0;
    font-family: var(--font-display, var(--font));
    font-variation-settings: 'CASL' 1;
    font-weight: 900;
    text-wrap: balance;
  }

  h1 {
    font-size: clamp(2rem, 5.4vw, 3.5rem);
    letter-spacing: -0.01em;
    line-height: 1.02;
  }

  h2,
  .dm b {
    font-size: 1.5rem;
    line-height: 1.1;
  }

  /* Until the characters are read, nobody knows whether there are any: "No characters yet" would flash up on every load. */
  .unread {
    visibility: hidden;
  }

  .how {
    max-width: 60ch;
    margin: 0.75rem 0 0;
  }

  .fan {
    max-width: 66ch;
    margin: 0.625rem 0 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .fan a {
    color: var(--ink);
    /* Inline padding leaves the lines where they are but makes the link a 44 px touch target. */
    padding-block: 0.75rem;
  }

  .warning {
    margin: 0 0 1.25rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--danger);
    border-radius: 0.5rem;
  }

  /* Something to do, not a failure. */
  .reminder {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin: 0 0 1.25rem;
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
  }

  .reminder p {
    flex: 1;
    min-width: min(14rem, 100%);
    margin: 0;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .rows {
    --slab-gap: 10px;
    /* How far a slab leans, on phones how far its long sides rise. */
    --slant: 64px;
    --rise: 18px;
    max-width: 82rem;
    margin-inline: auto;
  }

  .row {
    display: flex;
    height: clamp(300px, 52vh, 460px);
    margin-bottom: var(--slab-gap);
  }

  /* Several rows: the first still leads, the others are lower, so the page stays short. */
  .many .row {
    /* A lower slab leans less far, so that all of them lean at the same angle. */
    --slant: 42px;
    height: 290px;
  }

  .many .row:first-child {
    --slant: 52px;
    height: clamp(300px, 44vh, 380px);
  }

  .low {
    display: flex;
    --slant: 22px;
  }

  .new,
  .dm {
    position: relative;
    display: grid;
    flex: 1 1 0;
    align-content: center;
    gap: 0.5rem;
    min-width: 0;
    min-height: 150px;
    padding: 1.25rem 2.75rem;
    clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }

  .new {
    background: var(--slab, var(--surface));
  }

  /* Sharp corners like the slab it lies on; a round button looks like a guest there. */
  .buttons .primary {
    border-radius: 2px;
  }

  .new p {
    max-width: 52ch;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .dm {
    margin-left: calc(var(--slab-gap) - var(--slant));
    background: var(--fill-dm);
    color: var(--on-fill);
    text-decoration: none;
  }

  .dm-text {
    position: relative;
    display: grid;
    gap: 0.25rem;
    max-width: 24rem;
  }

  .dm:hover b,
  .dm:focus-visible b {
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 4px;
  }

  /* The slab's cut would cut an outline off: the ring goes around the text instead. */
  .dm:focus-visible {
    outline: none;
  }

  .dm:focus-visible .dm-text {
    outline: 3px solid var(--on-fill);
    outline-offset: 6px;
  }

  .dragon {
    --emblem-top: -20%;
    --emblem-height: 150%;
    position: absolute;
    inset: 0;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .backups {
    margin-top: 2.5rem;
  }

  .backups p {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
  }

  .size-line { display: flex; justify-content: flex-end; align-items: center; gap: 0.5rem; max-width: 74rem; margin: -0.5rem auto 0.5rem; padding-inline: clamp(1rem, 4vw, 2rem); color: var(--ink-muted); font-size: 0.875rem; }
  .sizes { display: flex; }
  .small-low .row, .small-low.many .row, .small-low.many .row:first-child { --slant: 18px; height: 128px; }
  .small-select .row, .small-select.many .row, .small-select.many .row:first-child { --slant: 32px; height: 232px; }

  @media (max-width: 699px) {
    .row,
    .many .row,
    .many .row:first-child {
      display: block;
      height: auto;
    }

    .small-low { --rise: 10px; }
    .small-low .row, .small-low.many .row, .small-low.many .row:first-child { height: auto; }
    .small-select .row, .small-select.many .row, .small-select.many .row:first-child { display: flex; --slant: 22px; height: 160px; }

    .low {
      display: block;
    }

    .new,
    .dm {
      min-height: 178px;
      padding: 2rem 1.25rem;
      clip-path: polygon(0 var(--rise), 100% 0, 100% calc(100% - var(--rise)), 0 100%);
    }

    .dm {
      margin: calc(var(--slab-gap) - var(--rise)) 0 0;
    }

    .dragon {
      --emblem-top: 0;
      --emblem-height: 100%;
    }
  }
</style>
