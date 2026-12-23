<!--
  One picture of the sheet: the portrait, or the organisation symbol. The frame itself picks a file (a file input
  inside its label, so Safari on the iPad opens the picker from the tap); with a picture there, "Change" and "Remove"
  sit under it. A file the browser can't read leaves the picture as it was.
-->
<script lang="ts">
  import type { SheetImage } from '../../engine/types.ts';
  import type { Texts } from '../../i18n.ts';
  import { SAFE_PICTURE } from '../../play/pictures.ts';
  import SHEET_ICONS from '../../play/sheet-icons.json' with { type: 'json' };

  interface Props {
    image: SheetImage | undefined;
    /** What the frame is, for screen readers ("Portrait"). */
    label: string;
    /** The empty frame's text ("Add a picture"). */
    empty: string;
    /** The frame's name when it changes the picture ("Change portrait"). */
    change: string;
    /** Square for the symbol, 4:5 for the portrait (as on the PDF). */
    shape: 'portrait' | 'square';
    disabled: boolean;
    /** Puts the file on the sheet (null removes the picture); false when it couldn't be read. */
    set: (file: File | null) => Promise<boolean>;
    t: Texts;
  }

  let { image, label, empty, change, shape, disabled, set, t }: Props = $props();
  let failed = $state(false);
  let busy = $state(false);

  /** Puts a picture on the sheet or takes it off; an error counts as a file that couldn't be read, never as busy. */
  async function put(file: File | null): Promise<void> {
    busy = true;
    failed = !(await set(file).catch(() => false)) && file !== null;
    busy = false;
  }

  async function picked(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // Emptied, so the same file can be picked again after a failure.
    input.value = '';
    if (file) await put(file);
  }

  /** Only pictures the app made itself are shown (see SAFE_PICTURE). */
  const src = $derived(image && SAFE_PICTURE.test(image.src) ? image.src : '');
  /** The empty frame's name: "Portrait: Add a picture", but "Symbol" once, not "Symbol: Symbol". */
  const emptyName = $derived(empty === label ? label : `${label}: ${empty}`);
</script>

<div class="picture {shape}">
  <label class="frame" class:empty={!src} aria-label={src ? change : emptyName}>
    <input type="file" accept="image/*" disabled={disabled || busy} onchange={picked} />
    {#if src}
      <img {src} alt={label} />
    {:else}
      <svg viewBox="0 0 512 512" aria-hidden="true">
        <path d={SHEET_ICONS[shape === 'square' ? 'symbol' : 'portrait']} />
      </svg>
      <span>{empty}</span>
    {/if}
  </label>
  {#if src}
    <div class="acts">
      <label class="button">
        <input type="file" accept="image/*" disabled={disabled || busy} onchange={picked} />
        {t.pictureChange}
      </label>
      <button type="button" class="quiet" disabled={disabled || busy} onclick={() => put(null)}>
        {t.pictureRemove}
      </button>
    </div>
  {/if}
  {#if failed}<p class="failed" role="alert">{t.pictureFailed}</p>{/if}
</div>

<style>
  .picture {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    min-width: 0;
  }

  .frame {
    display: flex;
    position: relative;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    width: 100%;
    max-width: 100%;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    background: var(--paper);
    color: var(--accent);
    font-weight: 700;
    text-align: center;
    cursor: pointer;
  }

  .portrait .frame {
    aspect-ratio: 4 / 5;
  }

  .square .frame {
    aspect-ratio: 1;
    font-size: 0.8125rem;
  }

  .frame.empty {
    padding: 0.5rem;
    border: 2px dashed var(--line);
  }

  .frame:has(input:focus-visible),
  .button:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .frame:has(input:disabled),
  .button:has(input:disabled) {
    cursor: default;
    opacity: 0.6;
  }

  .frame img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .frame svg {
    width: 45%;
    aspect-ratio: 1;
    fill: currentColor;
    /* A stand-in, not a picture: paler than the words under it. */
    opacity: 0.55;
  }

  /* The file inputs stay in the page (Safari opens a picker only from a real input) but out of sight. */
  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  /*
   * Side by side while both words fit; under a narrow portrait (a phone's Profile tab) "Remove" / German "Entfernen"
   * takes a row of its own instead of being cut.
   */
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .button,
  .acts button {
    display: inline-flex;
    position: relative;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    padding: 0 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 0.9375rem;
    cursor: pointer;
  }

  /* Each as wide as its word at least (the quiet one's box was narrower than "Entfernen"); they share what is left. */
  .button,
  .acts button {
    min-width: max-content;
  }

  /* Borderless, so it needs little padding: German "Ändern" and "Entfernen" fit side by side under the portrait. */
  .acts button.quiet {
    padding-inline: 0.25rem;
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
  }

  .failed {
    margin: 0;
    color: var(--danger);
    font-size: 0.875rem;
  }
</style>
