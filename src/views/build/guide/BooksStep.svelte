<!--
  The guide's first step: books and add-on scripts, asked in plain words instead of MPMB's Source Selection (which
  the guide answers with its defaults on a new character). "Only the free rules" is done at once; "We use add-on
  scripts" lists the scripts of the player's other characters in this browser with "Add here", and takes a file
  from the computer. Each one goes onto the sheet at once through MPMB's own files dialog, answered in the
  player's place (quiet: no Source Selection, no "successfully changed" note; MPMB's warnings still show).
-->
<script lang="ts">
  import { fileTitle, sameScript, scriptName } from '../../../build/add-ons.ts';
  import type { ScriptFile } from '../../../engine/add-ons.ts';
  import type { Books } from '../../../guide/guide.ts';
  import { fill } from '../../../i18n.ts';
  import type { Texts } from '../../../i18n.ts';
  import type { OpenCharacter, OtherScript, Session } from '../../../session.svelte.ts';

  interface Props {
    session: Session;
    open: OpenCharacter;
    books: Books | null;
    onbooks: (books: Books) => void;
    disabled: boolean;
    t: Texts;
  }

  let { session, open, books, onbooks, disabled, t }: Props = $props();

  let mine: ScriptFile[] = $state([]);
  let others: OtherScript[] = $state([]);
  let fileInput: HTMLInputElement | undefined = $state();
  /** Names of files that couldn't be read. */
  let unreadable: string[] = $state([]);

  // The lists again after every save: a file added here moves from "others" to "on this character".
  const updated = $derived(open.meta.updated);
  $effect(() => {
    void updated;
    if (books !== 'scripts') return;
    void Promise.all([session.scriptFiles(), session.otherScripts().catch(() => [])])
      .then(([files, theirs]) => {
        mine = files?.files ?? [];
        others = theirs;
      })
      .catch(() => undefined);
  });

  const offered = $derived(others.filter((other) => !mine.some((file) => sameScript(file.text, other.text))));
  const busy = $derived(disabled || open.status === 'opening' || open.status === 'working');

  const BYTES_PER_KB = 1024;
  const sizeOf = (text: string): number => Math.max(1, Math.round(new Blob([text]).size / BYTES_PER_KB));
  const title = (text: string, key: string): string => scriptName(text) ?? fileTitle(key);

  const add = (texts: string[]) => session.setScripts({ remove: [], add: texts }, true);

  async function picked(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    unreadable = [];
    const texts = await Promise.all(
      files.map((file) =>
        file.text().catch(() => {
          unreadable = [...unreadable, file.name];
          return null;
        }),
      ),
    );
    const good = texts.filter((text): text is string => text !== null);
    if (good.length) await add(good);
  }
</script>

<section class="panel">
  <h2>{t.guideBooksTitle}</h2>
  <p>{t.guideBooksBody}</p>
  <div class="choices">
    <button type="button" class="choice" aria-pressed={books === 'free'} {disabled} onclick={() => onbooks('free')}>
      <b>{t.guideBooksFree}</b><small>{t.guideBooksFreeLine}</small>
    </button>
    <button
      type="button"
      class="choice"
      aria-pressed={books === 'scripts'}
      {disabled}
      onclick={() => onbooks('scripts')}
    >
      <b>{t.guideBooksScripts}</b><small>{t.guideBooksScriptsLine}</small>
    </button>
  </div>

  {#if books === 'scripts'}
    {#if mine.length}
      <h3>{t.guideBooksHere}</h3>
      <ul>
        {#each mine as file (file.key)}
          <li>
            <span class="name"
              ><b>{title(file.text, file.key)}</b><small>{fill(t.guideBooksSize, { size: sizeOf(file.text) })}</small
              ></span
            >
            <span class="added">✓ {t.guideBooksAdded}</span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if offered.length}
      <h3>{t.guideBooksOthers}</h3>
      <ul>
        {#each offered as other (other.key + other.owner)}
          <li>
            <span class="name"
              ><b>{title(other.text, other.key)}</b><small
                >{fill(t.guideBooksIn, { name: other.owner, size: sizeOf(other.text) })}</small
              ></span
            >
            <button
              type="button"
              disabled={busy}
              aria-label={fill(t.guideBooksAddLabel, { name: title(other.text, other.key) })}
              onclick={() => void add([other.text])}>{t.guideBooksAdd}</button
            >
          </li>
        {/each}
      </ul>
    {/if}
    <button type="button" class="file" disabled={busy} onclick={() => fileInput?.click()}>{t.guideBooksAddFile}</button>
    <input bind:this={fileInput} type="file" multiple hidden onchange={(e) => void picked(e.currentTarget)} />
    {#if unreadable.length}<p class="note error">
        {unreadable.map((name) => fill(t.addOnsUnreadable, { name })).join(' ')}
      </p>{/if}
    <!-- What a script can do, said where scripts come in (security audit 2026-11-20, finding 08). -->
    <p class="note">{t.addOnsTrust}</p>
  {/if}
  <p class="note">{t.guideBooksAsk}</p>
</section>

<style>
  .panel {
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 800;
    line-height: 1.25;
  }

  .panel > p {
    max-width: 46rem;
    margin: 0.375rem 0 0;
    line-height: 1.45;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: 0.625rem;
    margin-top: 1rem;
  }

  .choice {
    display: grid;
    gap: 0.25rem;
    align-content: start;
    min-height: 5.5rem;
    padding: 0.875rem 1rem;
    border-radius: 0.75rem;
    line-height: 1.3;
    text-align: left;
  }

  .choice b {
    font-size: 1.0625rem;
  }

  .choice small {
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  /* The picked answer: a thicker accent border (padding one pixel less, so nothing moves) and a tick. */
  .choice[aria-pressed='true'] {
    padding: calc(0.875rem - 1px) calc(1rem - 1px);
    border: 2px solid var(--accent);
    background: var(--accent-soft);
  }

  .choice[aria-pressed='true'] b::before {
    content: '✓ ';
    color: var(--accent);
  }

  h3 {
    margin: 1rem 0 0.375rem;
    font-size: 0.9375rem;
    font-weight: 700;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 3.25rem;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .name {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .name small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .added {
    flex: none;
    padding: 0 1rem;
    color: var(--accent);
    font-weight: 700;
  }

  .file {
    margin-top: 0.75rem;
    border-style: dashed;
    color: var(--accent);
    font-weight: 600;
  }

  .note {
    margin: 0.75rem 0 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .note.error {
    color: var(--danger);
  }
</style>
