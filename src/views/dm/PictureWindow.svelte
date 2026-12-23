<!--
  Choosing a picture for a monster, an NPC or an item: one from this device (picked, dropped or pasted), or one of the
  icons, found by a word in either language. Nothing changes before "Use this one".
-->
<script lang="ts">
  import { fill, type Lang } from '../../i18n.ts';
  import { ICON_ARTISTS, ICON_LICENCE, ICON_SOURCE } from '../../dm/icon-artists.ts';
  import { findIcons, ICON_GROUPS, iconName, pathOf, type IconGroup, type IconKey } from '../../dm/icons.ts';
  import { drawnAs, iconPicture, type Picture as Kept } from '../../dm/pictures.ts';
  import { shrinkPicture } from '../../dm/shrink-picture.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import Picture from './Picture.svelte';

  interface Props {
    name: string;
    /** The one it has now; null: its usual icon. */
    picture: Kept | null;
    usual: IconKey;
    /** An item's window begins with the things, a creature's with the creatures. */
    item?: boolean;
    /** Where the picture will show, when that is more than the row it was opened from. */
    hint?: string;
    /** Keeps the choice (null: the usual icon); false when that failed. */
    onpick: (picture: Kept | null) => Promise<boolean>;
    onclose: () => void;
    d: DmTexts;
    locale: string;
  }

  let { name, picture, usual, item = false, hint = '', onpick, onclose, d, locale }: Props = $props();
  const lang: Lang = $derived(locale === 'de' ? 'de' : 'en');

  // The window opens with what is there now; it is drawn afresh for another one.
  // svelte-ignore state_referenced_locally
  let chosen: Kept | null = $state.raw(picture);
  let query = $state('');
  let problem = $state('');
  let input: HTMLInputElement | undefined = $state();

  const drawn = $derived(drawnAs(chosen, usual));
  const pressed = $derived('icon' in drawn ? drawn.icon : null);
  const order: readonly IconGroup[] = $derived(item ? ['thing', 'place', 'creature', 'person'] : ICON_GROUPS);
  const found = $derived(findIcons(query));
  const groups = $derived(
    order
      .map((group) => ({ group, icons: found.filter((icon) => icon.group === group) }))
      .filter(({ icons }) => icons.length),
  );

  /** Counts the choices: a large photo takes a moment to read, and by then another one may have been made. */
  let choices = 0;
  /** Settles when the picture given last is read. */
  let reading: Promise<void> = Promise.resolve();
  let busy = false;

  function take(file: File | undefined): void {
    if (!file) return;
    choices += 1;
    problem = '';
    busy = true;
    reading = read(file, choices);
  }

  async function read(file: File, choice: number): Promise<void> {
    const small = await shrinkPicture(file).catch(() => null);
    if (choice !== choices) return;
    busy = false;
    if (small) chosen = small;
    else problem = d.pictureUnread;
  }

  function picked(): void {
    take(input?.files?.[0]);
    // Emptied, or picking the same file again would change nothing.
    if (input) input.value = '';
  }

  /** A picture pasted anywhere in the window; pasted words go into the search as ever. */
  function pasted(event: ClipboardEvent): void {
    const file = event.clipboardData?.files[0];
    if (!file) return;
    event.preventDefault();
    take(file);
  }

  /** Without this the browser would leave the app and show the file. */
  function dropped(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file) take(file);
    else problem = d.pictureUnread;
  }

  function choose(key: IconKey): void {
    choices += 1;
    busy = false;
    problem = '';
    chosen = key === usual ? null : iconPicture(key);
  }

  async function keep(): Promise<void> {
    // Tapped before the photo was read: it is what "this one" means. One that can't be read says so and stays open.
    if (busy) {
      await reading;
      if (busy || problem) return;
    }
    if (await onpick(chosen)) onclose();
    else problem = d.saveFailed;
  }
</script>

<svelte:window onpaste={pasted} ondragover={(event) => event.preventDefault()} ondrop={dropped} />

<Modal title={fill(d.pictureFor, { name })} onescape={onclose} closeLabel={d.close} wide>
  <div class="now">
    <Picture picture={chosen} icon={usual} />
    <div>
      <button type="button" onclick={() => input?.click()}>{d.pictureFromDevice}</button>
      <p>{d.pictureHint} {hint}</p>
    </div>
    <input
      bind:this={input}
      class="hidden"
      type="file"
      accept="image/*"
      tabindex="-1"
      aria-hidden="true"
      onchange={picked}
    />
  </div>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}

  <label class="search">
    <span>{d.pictureIcons}</span>
    <input type="search" bind:value={query} placeholder={d.pictureSearch} autocomplete="off" spellcheck="false" />
  </label>
  {#each groups as { group, icons } (group)}
    <section aria-labelledby="icons-{group}">
      <h3 id="icons-{group}">{d[`icons_${group}`]}</h3>
      <div class="grid">
        {#each icons as icon (icon.key)}
          {@const label = iconName(icon.key, lang)}
          <button
            type="button"
            aria-pressed={icon.key === pressed}
            aria-label={label}
            title={label}
            onclick={() => choose(icon.key)}
          >
            <svg viewBox="0 0 512 512" aria-hidden="true"><path d={pathOf(icon.key)} /></svg>
          </button>
        {/each}
      </div>
    </section>
  {:else}
    <p class="none">{d.pictureNone}</p>
  {/each}
  <p class="credit">
    {d.pictureCredit}
    <a href={ICON_SOURCE} target="_blank" rel="noopener">game-icons.net</a>: {ICON_ARTISTS.join(', ')}.
    <a href={ICON_LICENCE} target="_blank" rel="noopener">CC BY 3.0</a>
  </p>

  {#snippet actions()}
    {#if chosen}<button type="button" class="quiet" onclick={() => choose(usual)}>{d.pictureUsual}</button>{/if}
    <button type="button" class="primary" onclick={() => void keep()}>{d.pictureUse}</button>
  {/snippet}
</Modal>

<style>
  .now {
    --pic: 5rem;

    display: flex;
    align-items: center;
    gap: 1rem;
    margin-bottom: 1rem;
  }

  .now p,
  .credit,
  .none {
    margin: 0.375rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hidden {
    display: none;
  }

  .problem {
    margin: 0 0 1rem;
    color: var(--danger);
    font-weight: 700;
  }

  .search {
    display: grid;
    gap: 0.25rem;
  }

  .search span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .search input {
    width: 100%;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  h3 {
    margin: 0.75rem 0 0.25rem;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(3.25rem, 1fr));
    gap: 0.375rem;
  }

  .grid button {
    display: grid;
    height: 3.25rem;
    place-items: center;
    padding: 0;
    color: var(--ink-muted);
  }

  .grid svg {
    width: 2.125rem;
    height: 2.125rem;
    fill: currentcolor;
  }

  .grid [aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 1px var(--accent);
    color: var(--accent);
  }

  .credit {
    margin-top: 1rem;
  }

  .credit a {
    /* A line of text high to look at, a finger high to tap. */
    display: inline-block;
    min-width: var(--tap);
    margin: -0.75rem 0;
    padding: 0.75rem 0;
    color: var(--accent);
  }
</style>
