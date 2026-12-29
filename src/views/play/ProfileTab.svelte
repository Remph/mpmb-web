<!--
  Who the character is: experience points, appearance, personality, allies and enemies, backstory. Every box is one of
  the sheet's own fields (page 1, the background page and the notes page of the PDF), saved a
  moment after the last key (typed.svelte.ts), so typing doesn't run MPMB's scripts on every key. The portrait sits left of the
  appearance, the organisation symbol under faction, rank and renown.
-->
<script lang="ts">
  import type { ImageSlot, SheetImages } from '../../engine/types.ts';
  import type { Texts, UiKey } from '../../i18n.ts';
  import { LINE_ICONS } from '../../line-icons.ts';
  import type { Step } from '../../session.svelte.ts';
  import { pictureKind, SAFE_PICTURE, type Face } from '../../play/pictures.ts';
  import { choicesOf, valueOf } from '../../play/read.ts';
  import { savesTyped } from '../../typed.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import Experience from './Experience.svelte';
  import FaceWindow from './FaceWindow.svelte';
  import Picture from './Picture.svelte';

  interface Props {
    fields: FieldViews;
    images: SheetImages;
    disabled: boolean;
    change: (steps: Step[]) => void;
    setImage: (slot: ImageSlot, file: File | null) => Promise<boolean>;
    /** Where the face is in the portrait, and how to change it (the start page's view of the picture). */
    face: Face | undefined;
    setFace: (face: Face) => void;
    t: Texts;
  }

  let { fields, images, disabled, change, setImage, face, setFace, t }: Props = $props();

  const portrait = $derived(images.portrait && SAFE_PICTURE.test(images.portrait.src) ? images.portrait.src : '');
  /** A photo, which the start page cuts to its slab. A figure without a background stands there whole. */
  let photo = $state('');
  $effect(() => {
    const src = portrait;
    if (src) void pictureKind(src).then((kind) => (photo = kind === 'photo' ? src : ''));
  });
  let placing = $state(false);

  type Box = readonly [field: string, label: UiKey];
  const FACTS: Box[] = [
    ['Age', 'age'],
    ['Height', 'height'],
    ['Weight', 'weight'],
    ['Sex', 'gender'],
    ['Eyes colour', 'eyes'],
    ['Hair colour', 'hair'],
    ['Skin colour', 'skin'],
    ['Alignment', 'alignment'],
  ];
  const PERSONALITY: Box[] = [
    ['Personality Trait', 'traits'],
    ['Ideal', 'ideal'],
    ['Bond', 'bond'],
    ['Flaw', 'flaw'],
  ];
  const ALLIES: Box[] = [
    ['Background_Organisation', 'allies'],
    ['Background_Enemies', 'enemies'],
  ];
  const FACTION: Box[] = [
    ['Background_Faction.Text', 'faction'],
    ['Background_FactionRank.Text', 'factionRank'],
    ['Background_Renown.Text', 'renown'],
  ];

  /** The stored text, with Acrobat's line breaks ("\r") as the browser's. */
  const text = (field: string): string => valueOf(fields, field).replace(/\r/g, '\n');
  /** Tall enough for what is there plus a line to type on. */
  const rows = (field: string): number => Math.max(2, text(field).split('\n').length + 1);

  function save(field: string, value: string) {
    if (value.trim() !== text(field)) change([{ edit: field, text: value }]);
  }
</script>

{#snippet facts(boxes: Box[])}
  <div class="facts">
    {#each boxes as [field, label] (field)}
      {#if fields[field]}
        {const choices = $derived(choicesOf(fields, field))}
        <div class={['fact', { choices: choices.length }]}>
          <label>
            <span>{t[label]}</span>
            <input
              type="text"
              {disabled}
              {@attach savesTyped(
                () => text(field),
                (value) => save(field, value),
              )}
            />
          </label>
          {#if choices.length}
            <!--
              The PDF's drop-down (Alignment) lets you type or pick. The input keeps the typing; this
              select is the picking, drawn as a ▾ so it opens the system's own list (a wheel on the iPad).
            -->
            <span class="pick">
              <select
                aria-label={`${t[label]}: ${t.chooseFromList}`}
                lang="en"
                value={choices.some(([value]) => value === text(field)) ? text(field) : ''}
                {disabled}
                onchange={(event) => save(field, event.currentTarget.value)}
              >
                <option value="" disabled hidden>{t.chooseFromList}</option>
                {#each choices as [value, shown] (value)}<option {value}>{shown}</option>{/each}
              </select>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={LINE_ICONS.down} /></svg>
            </span>
          {/if}
        </div>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet texts(boxes: Box[])}
  <div class="texts">
    {#each boxes as [field, label] (field)}
      {#if fields[field]}
        <label class="text">
          <span>{t[label]}</span>
          <textarea
            rows={rows(field)}
            {disabled}
            {@attach savesTyped(
              () => text(field),
              (value) => save(field, value),
            )}></textarea>
        </label>
      {/if}
    {/each}
  </div>
{/snippet}

<Experience {fields} {disabled} {change} {t} />

<section class="panel" aria-labelledby="appearance-title">
  <h2 id="appearance-title">{t.appearance}</h2>
  <div class="hero">
    <div class="portrait">
      <Picture
        image={images.portrait}
        label={t.portrait}
        empty={t.portraitAdd}
        change={t.portraitChange}
        shape="portrait"
        {disabled}
        set={(file) => setImage('portrait', file)}
        {t}
      />
      {#if portrait && photo === portrait}
        <button type="button" class="face" {disabled} onclick={() => (placing = true)}>{t.faceButton}</button>
      {/if}
    </div>
    <div class="beside">
      {@render facts(FACTS)}
      {@render texts([['Background_Appearance', 'description']])}
    </div>
  </div>
</section>

<section class="panel" aria-labelledby="personality-title">
  <h2 id="personality-title">{t.personality}</h2>
  {@render texts(PERSONALITY)}
</section>

<section class="panel" aria-labelledby="allies-title">
  <h2 id="allies-title">{t.alliesEnemies}</h2>
  {@render texts(ALLIES)}
  {@render facts(FACTION)}
  <div class="symbol">
    <Picture
      image={images.symbol}
      label={t.symbol}
      empty={t.symbol}
      change={t.symbolChange}
      shape="square"
      {disabled}
      set={(file) => setImage('symbol', file)}
      {t}
    />
    <p>{t.symbolHint}</p>
  </div>
</section>

<section class="panel" aria-labelledby="backstory-title">
  <h2 id="backstory-title">{t.backstory}</h2>
  {@render texts([['Background_History', 'backstory']])}
</section>

{#if placing && portrait}
  <FaceWindow src={portrait} {face} onsave={setFace} onclose={() => (placing = false)} {t} />
{/if}

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0.625rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  /* The portrait on the left, about as wide as on the PDF; the appearance boxes beside it. */
  .hero {
    display: grid;
    grid-template-columns: 9.5rem minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
  }

  .portrait {
    display: grid;
    gap: 0.375rem;
    min-width: 0;
  }

  .face {
    padding: 0 0.5rem;
    font-size: 0.9375rem;
  }

  .beside {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
  }

  .symbol {
    display: grid;
    grid-template-columns: 9.5rem minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
  }

  .symbol p {
    margin: 0.25rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 7.5rem), 1fr));
    gap: 0.375rem;
  }

  /* The label sits inside the box, above the value, so the whole box is the field to tap. */
  .fact {
    position: relative;
    color: var(--ink-muted);
    font-size: 0.75rem;
  }

  .fact label > span {
    position: absolute;
    top: 0.25rem;
    left: 0.5rem;
    pointer-events: none;
  }

  .fact input {
    width: 100%;
    min-height: 3.25rem;
    padding: 1.125rem 0.5rem 0.25rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
    font-weight: 700;
  }

  .fact input:focus {
    border-color: var(--accent);
    outline: none;
  }

  /* Two boxes wide, so "Chaotic Neutral" fits next to the ▾. */
  .fact.choices {
    grid-column: span 2;
  }

  /*
   * Where only one box fits in a row (beside the portrait on a phone), a second column made for it would
   * stick out past the screen's edge; there the one column is wide enough. 15.375 rem is two boxes and the
   * gap (13.375 rem with the phone's narrower boxes below).
   */
  .facts {
    container-type: inline-size;
  }

  @container (max-width: 15.374rem) {
    .fact.choices {
      grid-column: auto;
    }
  }

  @media (max-width: 699px) {
    @container (min-width: 13.375rem) {
      .fact.choices {
        grid-column: span 2;
      }
    }
  }

  /* Room on the right for the ▾, which covers the box's full height so it is easy to hit. */
  .fact.choices input {
    padding-right: 2.75rem;
  }

  .pick {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 2.75rem;
    display: grid;
    place-items: center;
    /*
     * Clipped: WebKit lets the invisible select's own text stick out past the arrow, which scrolled the page
     * sideways once the portrait narrowed the boxes. The dividing line is a shadow, not a border, so the
     * select still covers the full 44 px (2.75rem) inside the clip.
     */
    overflow: hidden;
    border-radius: 0 0.5rem 0.5rem 0;
    box-shadow: inset 1px 0 0 var(--line);
    color: var(--ink-muted);
  }

  /* The select itself is invisible on top of the arrow: its own text would repeat the input's. */
  .pick select {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
    /* Invisible, but a phone still zooms into a box under 16 px when it gets the focus. */
    font-size: 1rem;
  }

  .pick:hover,
  .pick:has(select:focus-visible) {
    background: var(--hover);
    color: var(--ink);
  }

  .pick:has(select:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .pick:has(select:disabled) {
    opacity: 0.5;
  }

  .pick svg {
    width: 1.25rem;
    height: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.25;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Two side by side where there is room (traits next to ideal), one below the other on narrow columns. */
  .texts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: 0.5rem;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.875rem;
    font-weight: 700;
  }

  textarea {
    width: 100%;
    min-height: var(--tap);
    padding: 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
    font-weight: 400;
    resize: vertical;
  }

  textarea:focus {
    border-color: var(--accent);
    outline: none;
    background: var(--surface);
  }

  /*
   * On a phone, a slightly narrower portrait and boxes keep two boxes a row beside it at about 400 px, instead of one
   * long column.
   */
  @media (max-width: 699px) {
    .hero {
      grid-template-columns: 8rem minmax(0, 1fr);
    }

    .facts {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 6.5rem), 1fr));
    }
  }
</style>
