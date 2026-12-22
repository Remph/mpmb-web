<!-- The start page: the characters in this browser, importing PDFs, backups. -->
<script lang="ts">
  import { guide } from '../guide/guide.svelte.ts';
  import { SHEET_ID } from '../engine/sheet-id.ts';
  import type { Texts } from '../i18n.ts';
  import { counted, fill } from '../i18n.ts';
  import { MPMB_DOWNLOAD, MPMB_PATREON } from '../mpmb-links.ts';
  import { SAFE_PICTURE } from '../play/pictures.ts';
  import type { Session } from '../session.svelte.ts';
  import { look } from '../look.svelte.ts';
  import { dueForBackup, isSafari } from '../store/backup-reminder.ts';
  import Notes from './Notes.svelte';
  import SyncLine from './sync/SyncLine.svelte';

  interface Props {
    session: Session;
    t: Texts;
    lang: string;
  }

  let { session, t, lang }: Props = $props();
  let pdfInput: HTMLInputElement | undefined = $state();
  let backupInput: HTMLInputElement | undefined = $state();
  const importing = $derived(session.notes.some((n) => n.kind === 'busy'));
  /** No character in this browser yet: the page leads to New character instead of Import. */
  const empty = $derived(session.characters.length === 0);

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

  const changed = (iso: string) =>
    new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });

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

<section class="head">
  <h1>{t.charactersTitle}</h1>
  <div class="row">
    <!-- MPMB's condition for this site: point people to the official sheet (see mpmb-links.ts). -->
    <a class="button" href={MPMB_DOWNLOAD} target="_blank" rel="noopener" aria-label={t.getPdfLabel}>
      {t.getPdf}
    </a>
    <!--
      While no character exists, making one is the main action, last in the row (finding 09, Nick picked A,
      2026-12-11): a newcomer without MPMB's PDF needs none. Once there are characters, importing leads again.
    -->
    {#if empty}
      <button type="button" disabled={importing} onclick={() => pdfInput?.click()}>{t.importPdf}</button>
      <button type="button" class="primary" disabled={importing || creating} onclick={newCharacter}>
        {t.newCharacter}
      </button>
    {:else}
      <button type="button" disabled={importing || creating} onclick={newCharacter}>{t.newCharacter}</button>
      <button type="button" class="primary" disabled={importing} onclick={() => pdfInput?.click()}>
        {t.importPdf}
      </button>
    {/if}
  </div>
  <input
    bind:this={pdfInput}
    type="file"
    accept=".pdf,application/pdf"
    multiple
    hidden
    onchange={(e) => pickedPdfs(e.currentTarget)}
  />
</section>
<p class="hint">
  {fill(empty ? t.startHintEmpty : t.importHint, { version: SHEET_ID.version })}
  {t.getPdfFrom} <a href={MPMB_PATREON} target="_blank" rel="noopener">{t.mpmbPatreon}</a>.
</p>

<Notes notes={session.notes} />

{#if !session.client.answersPopUps}
  <!-- Without the page's isolation headers MPMB's questions can't wait for an answer:
       said here too, so a check on a new device (the iPad) sees it at once. -->
  <p class="warning">{t.notIsolated}</p>
{/if}

{#if due.length}
  <div class="reminder" role="status">
    <span class="icon" aria-hidden="true">⤓</span>
    <p><strong>{dueText}</strong> {t.backupDueWhy}{safari ? ` ${t.backupDueSafari}` : ''}</p>
    <button type="button" class="primary" onclick={() => session.backUp()}>{t.backUpAll}</button>
  </div>
{/if}

{#if !session.storageError}
  <SyncLine {session} {t} />
{/if}

{#if session.storageError}
  <Notes notes={[{ id: 0, kind: 'error', text: fill(t.storageFailed, { reason: session.storageError }) }]} />
{/if}

<!-- Always here: a live region that comes with its text is often not read out. -->
<p class="sr-only" role="status">
  {openingName === null ? '' : fill(t.cardOpeningName, { name: openingName })}
</p>
{#if session.characters.length}
  <ul class="characters">
    {#each session.characters as character (character.id)}
      {@const addOns = character.addOns.files.length + Number(character.addOns.manual)}
      {@const portrait = character.portrait && SAFE_PICTURE.test(character.portrait) ? character.portrait : ''}
      {@const mark = session.sync.mark(character)}
      {@const lease = session.sync.heldElsewhere(character.id)}
      {@const opening = session.opening === character.id}
      <!-- With sheet colours on, the card in the character's colour from its sheet (app.css, [data-sheet]). -->
      <li data-sheet={look.current.sheetColors ? character.color : undefined}>
        <a class="card" class:pictured={portrait} aria-busy={opening} href={`#/character/${character.id}`}>
          {#if portrait}<img class="thumb" src={portrait} alt="" />{/if}
          <span class="name">{character.name || t.unnamed}</span>
          <span class="line">{[character.classes, character.species].filter(Boolean).join(' · ')}</span>
          <!-- "Opening …" lies over the line, which keeps its room: the card keeps its height and nothing moves
               under a finger, also where the line needs two rows. -->
          <span class="line muted state" class:opening>
            <span class="was">
              {fill(t.changedOn, { date: changed(character.updated) })}{addOns
                ? ` · ${counted(t.addOnCountOne, t.addOnCount, addOns)}`
                : ''}
              {#if lease}
                · <span class="held">{fill(t.syncCardOpenOn, { device: lease.device })}</span>
              {:else if mark === 'synced'}
                · <span class="synced">☁ {t.syncCardSynced}</span>
              {:else if mark === 'waiting'}
                · {session.sync.auto ? t.syncCardWaiting : t.syncCardHereOnly}
              {/if}
            </span>
            {#if opening}<span class="opening-mark">{t.cardOpening}</span>{/if}
          </span>
          {#if character.sheetUpdate && !character.sheetUpdate.seen}
            <span class="line updated">↻ {fill(t.updListMark, { to: character.sheetUpdate.to })}</span>
          {/if}
        </a>
        <div class="actions">
          <button type="button" onclick={() => session.backUp([character.id])}>{t.backUp}</button>
          <button type="button" class="quiet" onclick={() => session.remove(character)}>{t.delete}</button>
        </div>
      </li>
    {/each}
  </ul>
{:else if !importing}
  <p class="empty"><b>{t.noCharacters}</b>{t.noCharactersHow}</p>
{/if}

<!-- The game master's area: one line, for whoever leads the game. -->
<a class="dm-line" href="#/dm">
  <span><b>{t.dmLineTitle}</b><small>{t.dmLineText}</small></span>
  <span class="go">{t.dmLineOpen} ›</span>
</a>

<section class="backups">
  <p class="hint">{session.sync.on ? t.storedSynced : t.storedHere}</p>
  <div class="row">
    <button type="button" disabled={!session.characters.length} onclick={() => session.backUp()}>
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

<style>
  .dm-line {
    display: flex;
    align-items: center;
    gap: 1rem;
    margin: 0 0 1.25rem;
    padding: 0.75rem 1rem;
    min-height: var(--tap);
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
    color: inherit;
    text-decoration: none;
  }

  .dm-line:hover {
    background: var(--hover);
  }

  .dm-line > span:first-child {
    flex: 1;
    min-width: 0;
  }

  .dm-line b {
    display: block;
    font-weight: 700;
  }

  .dm-line small {
    display: block;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .dm-line .go {
    color: var(--accent);
    font-weight: 700;
    white-space: nowrap;
  }

  .warning {
    margin: 0 0 1.25rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--danger);
    border-radius: 0.5rem;
  }

  /* Like the update line in the play view: something to do, not a failure. */
  .reminder {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin: 0 0 1.25rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--accent);
    border-radius: 0.5rem;
    background: var(--accent-soft);
  }

  .reminder .icon {
    font-weight: 700;
    color: var(--accent);
  }

  .reminder p {
    flex: 1;
    min-width: min(14rem, 100%);
    margin: 0;
  }

  .updated {
    color: var(--accent);
    font-weight: 500;
  }

  .synced {
    color: var(--ok);
    font-weight: 600;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .state {
    display: grid;
  }

  .state > * {
    grid-area: 1 / 1;
  }

  .state.opening .was {
    visibility: hidden;
  }

  .opening-mark {
    color: var(--accent);
    font-weight: 600;
  }

  .opening-mark::before {
    content: '';
    display: inline-block;
    width: 0.75rem;
    height: 0.75rem;
    margin-right: 0.375rem;
    border: 2px solid var(--line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: turn 0.8s linear infinite;
    vertical-align: -0.1rem;
  }

  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .opening-mark::before {
      animation: none;
    }
  }

  .held {
    color: var(--accent);
    font-weight: 600;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
  }

  h1 {
    margin: 0;
    font-size: clamp(1.75rem, 4vw, 2.25rem);
    line-height: 1.1;
  }

  .hint {
    color: var(--ink-muted);
    margin: 0.5rem 0 1.25rem;
  }

  .hint a {
    color: var(--accent);
    /* Inline padding leaves the lines where they are but makes the link a 44 px touch target. */
    padding-block: 0.75rem;
  }

  /* A link that looks like the other buttons: it leaves the app, so it's no <button>. */
  .button {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 1rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    text-decoration: none;
  }

  .button:hover {
    background: var(--hover);
  }

  .characters {
    list-style: none;
    margin: 0 0 2rem;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: 0.75rem;
  }

  .characters li {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
    overflow: hidden;
  }

  /* A sheet colour: a band on top, the name in it (the accent, set by [data-sheet]). */
  .characters li[data-sheet] {
    border-top: 4px solid var(--accent);
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    padding: 0.875rem 1rem 0.5rem;
    color: inherit;
    text-decoration: none;
    flex: 1;
  }

  /* With a portrait: the small picture on the left, the three lines beside it. */
  .card.pictured {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    column-gap: 0.875rem;
    align-content: start;
  }

  .card.pictured > :not(.thumb) {
    grid-column: 2;
  }

  .thumb {
    grid-row: 1 / span 3;
    width: 4.5rem;
    max-width: 100%;
    aspect-ratio: 4 / 5;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    object-fit: cover;
  }

  .card:hover .name,
  .card:focus-visible .name {
    text-decoration: underline;
  }

  .name {
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--accent);
  }

  .muted {
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    padding: 0.25rem 1rem 0.875rem;
  }

  .empty {
    margin: 1.5rem 0 2rem;
    padding: 1.5rem;
    border: 1px dashed var(--line);
    border-radius: 0.75rem;
    text-align: center;
    color: var(--ink-muted);
  }

  .empty b {
    display: block;
    margin-bottom: 0.375rem;
    color: var(--ink);
  }

  .backups {
    border-top: 1px solid var(--line);
    padding-top: 1rem;
  }

  .backups .hint {
    margin-top: 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
