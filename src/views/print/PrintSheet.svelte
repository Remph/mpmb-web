<!--
  The app's own print layout: the character on A4 paper, in the app's look, not the PDF's. CharacterView mounts it only
  while the browser prints (`beforeprint` to `afterprint`), and `@media print` in app.css hides everything else, so the
  browser's own print dialog does the paging, the paper size and "Save as PDF".
  White paper is the ground and the colour sits in letters, numbers and thin lines: the sheet comes out of a printer at
  home. With `blank`, what changes during play (current hit points, used uses and slots) is left empty for a pencil.
-->
<script lang="ts">
  import type { UltCharges } from '../../homebrew/ult-charges/ult.ts';
  import type { Texts } from '../../i18n.ts';
  import type { SheetColor } from '../../look.ts';
  import { DEFAULT_NOTES_TITLE } from '../../play/notes.ts';
  import type { Face } from '../../play/pictures.ts';
  import { choosesSpells, filledNotesPages, firstPiece } from '../../play/print.ts';
  import type { PrintPart } from '../../play/print.ts';
  import { readFeatures, readInventory, valueOf } from '../../play/read.ts';
  import { readSpells } from '../../play/spells.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import RichText from '../play/RichText.svelte';
  import type { PrintPictures } from './pictures.ts';
  import './print.css';
  import PrintInventory from './PrintInventory.svelte';
  import PrintMain from './PrintMain.svelte';
  import PrintProfile from './PrintProfile.svelte';
  import PrintSpells from './PrintSpells.svelte';

  interface Props {
    fields: FieldViews;
    pictures: PrintPictures;
    /** Where the face is in the portrait, when the player picked the spot. */
    face?: Face | undefined;
    /** The character's sheet colour; null for the usual purple. */
    color?: SheetColor | null;
    parts: PrintPart[];
    blank: boolean;
    /** The spells that can be cast today first. */
    ready: boolean;
    /** The ult charges (a house rule, app-only), or null while their homebrew switch is off. */
    ult?: UltCharges | null;
    t: Texts;
  }

  let { fields, pictures, face, color = null, parts, blank, ready, ult = null, t }: Props = $props();
  const has = (part: PrintPart): boolean => parts.includes(part);

  const name = $derived(valueOf(fields, 'PC Name') || t.unnamed);
  const features = $derived(readFeatures(fields));
  const spells = $derived(readSpells(fields));
  const notes = $derived(filledNotesPages(fields));
  const text = (field: string): string => valueOf(fields, field).replace(/\r/g, '\n').trim();
</script>

<div class="print-sheet" data-colour={color} aria-hidden="true">
  {#if has('main')}<PrintMain {fields} {pictures} {face} {blank} {ult} {name} {t} />{/if}

  {#if has('features') && features.length}
    <section class="part features">
      <h2 class="part-title" style:--room="{firstPiece(features[0]?.text ?? '')}mm">
        {t.features} <small>{name}</small>
      </h2>
      <div class="flow">
        {#each features as block, i (i)}
          <div class="block">
            {#if block.title}<h3>{block.title}</h3>{/if}
            <RichText text={block.text} paper />
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if has('spells') && spells.length}
    <PrintSpells sources={spells} ready={ready && choosesSpells(fields)} {blank} {name} {t} />
  {/if}

  {#if has('inventory')}
    <PrintInventory inventory={readInventory(fields)} holdings={text('Extra.Other Holdings')} {name} {t} />
  {/if}

  {#if has('notes')}
    {#each notes as page (page.prefix)}
      <section class="part notes">
        <h2 class="part-title" style:--room="{firstPiece(page.left || page.right)}mm">
          {page.title && page.title !== DEFAULT_NOTES_TITLE ? page.title : t.notes} <small>{name}</small>
        </h2>
        <div class="flow">
          <RichText text={page.left} gaps paper />
          <RichText text={page.right} gaps paper />
        </div>
      </section>
    {/each}
  {/if}

  {#if has('profile')}<PrintProfile {text} {pictures} {face} {name} {t} />{/if}
</div>

<style>
  /* The parts follow each other and share a sheet where they fit. Two begin their own: whatever follows the main page,
     and Ready today, which is the page to have at hand. */
  .print-sheet > :global(.part + .part) {
    margin-top: 5.5mm;
  }

  .print-sheet > :global(.main + .part),
  .print-sheet > :global(.part + .today) {
    margin-top: 0;
    break-before: page;
  }
</style>
