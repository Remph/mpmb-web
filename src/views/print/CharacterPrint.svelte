<!--
  Printing the open character with the app's own print sheet: the window that asks what goes on paper, and the sheet
  itself, which is on the page only while the browser prints. Ctrl+P works too, without the window.
-->
<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import type { RuleInPlay } from '../../homebrew/parts.ts';
  import type { Texts } from '../../i18n.ts';
  import { look } from '../../look.svelte.ts';
  import { sheetColor } from '../../look.ts';
  import { choosesSpells, printableParts, type PrintPart } from '../../play/print.ts';
  import type { Back } from '../../popups/back.ts';
  import type { OpenCharacter } from '../../session.svelte.ts';
  import { loadPrintFonts } from './fonts.ts';
  import { loadPictures, NO_PICTURES } from './pictures.ts';
  import { printSheet } from './print-sheet.svelte.ts';
  import PrintWindow from './PrintWindow.svelte';

  interface Props {
    open: OpenCharacter;
    rules: readonly RuleInPlay[];
    /** Whether the print window is open. */
    asking: boolean;
    /** The window's arrow back to the menu it was opened from. */
    back: Back;
    t: Texts;
  }

  let { open, rules, asking = $bindable(), back, t }: Props = $props();

  /** The parts and the pencil choice from the print window; null until it was used (Ctrl+P prints every part). */
  let parts = $state<PrintPart[] | null>(null);
  let blank = $state(true);
  let ready = $state(true);
  /** Only while the browser prints: the print sheet reads every part, too much to redo on each tap. */
  let printing = $state(false);
  /** Read only while the print window is open or the browser prints: it reads every part of the sheet. */
  const printable = $derived(asking || printing ? printableParts(open.fields) : []);

  /** Fails when the print sheet can't be loaded; the print window says so. */
  async function print(picked: PrintPart[], choices: { ready: boolean; blank: boolean }): Promise<void> {
    if (!printSheet.shown) {
      await printSheet.load();
      // Closed while it loaded: the player doesn't want to print any more.
      if (!asking) return;
    }
    parts = picked;
    ready = choices.ready;
    blank = choices.blank;
    asking = false;
    window.print();
  }

  // Loaded with the character, not when it prints: too late by then (pictures.ts).
  let pictures = $state.raw(NO_PICTURES);
  $effect(() => {
    pictures = loadPictures(open.images);
  });
  onMount(loadPrintFonts);
  onMount(loadPrintSheet);

  function loadPrintSheet() {
    // Without the network, and not stored yet: the next print tries again.
    printSheet.load().catch(() => {});
  }

  // The browser's own Print (Ctrl+P) works too: the sheet is drawn just before the browser lays out the pages.
  function beforePrint() {
    flushSync(() => (printing = true));
  }

  function afterPrint() {
    printing = false;
    loadPrintSheet();
  }
</script>

<svelte:window onbeforeprint={beforePrint} onafterprint={afterPrint} />

{#if asking}
  <div class="screen-only">
    <PrintWindow
      available={printable}
      parts={parts ?? printable}
      prepares={choosesSpells(open.fields)}
      {ready}
      {blank}
      onprint={print}
      onclose={() => (asking = false)}
      {back}
      {t}
    />
  </div>
{/if}

{#if !printSheet.shown}
  <!-- Printed before the sheet was there, which would give an empty page. On the page all along: Chrome draws nothing new then. -->
  <p class="print-only">{t.printNotLoaded}</p>
{:else if printing}
  <printSheet.shown
    fields={open.fields}
    {pictures}
    face={open.meta.homebrew?.face}
    color={look.current.sheetColors ? sheetColor(open.fields['Color.Theme']?.value) : null}
    parts={(parts ?? printable).filter((part) => printable.includes(part))}
    {ready}
    {blank}
    {rules}
    {t}
  />
{/if}
