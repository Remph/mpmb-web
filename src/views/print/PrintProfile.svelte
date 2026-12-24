<!-- The person on paper: portrait, looks and personality on top, the people they know, then the backstory. -->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import { listedNames } from '../../play/print.ts';
  import type { Face } from '../../play/pictures.ts';
  import { put } from './pictures.ts';
  import type { PrintPictures } from './pictures.ts';

  interface Props {
    /** A field's text, with "\n" between its lines. */
    text: (field: string) => string;
    pictures: PrintPictures;
    /** Where the face is in the portrait, when the player picked the spot. */
    face: Face | undefined;
    /** The character's name. */
    name: string;
    t: Texts;
  }

  let { text, pictures, face, name, t }: Props = $props();

  const filled = (fields: readonly (readonly [string, string])[]) =>
    fields.map(([field, label]) => ({ label, value: text(field) })).filter(({ value }) => value);

  const facts = $derived(
    filled([
      ['Age', t.age],
      ['Height', t.height],
      ['Weight', t.weight],
      ['Sex', t.gender],
      ['Eyes colour', t.eyes],
      ['Hair colour', t.hair],
      ['Skin colour', t.skin],
    ]),
  );
  const personality = $derived(
    filled([
      ['Personality Trait', t.traits],
      ['Ideal', t.ideal],
      ['Bond', t.bond],
      ['Flaw', t.flaw],
    ]),
  );
  const people = $derived(
    filled([
      ['Background_Organisation', t.allies],
      ['Background_Enemies', t.enemies],
    ]),
  );
  const looks = $derived(text('Background_Appearance'));
  // An empty line starts a new paragraph. Try it: https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=One%0A%0ATwo
  const story = $derived(
    text('Background_History')
      .split(/\n\s*\n/)
      .filter(Boolean),
  );
  /** The portrait's frame is square. */
  const FRAME = 1;
</script>

<section class="part profile">
  <!-- The title, the portrait and the facts stay together: the portrait was cut in two at a page's end. -->
  <div class="keep">
    <h2 class="part-title">{t.tabProfile} <small>{name}</small></h2>
    <div class="top" class:pictured={pictures.portrait}>
      {#if pictures.portrait}<div class="picture portrait" {@attach put(pictures.portrait, FRAME, face)}></div>{/if}
      <div>
        {#if facts.length}
          <ul class="facts">
            {#each facts as fact (fact.label)}
              <li><span>{fact.label}</span><i class="lead"></i><b>{fact.value}</b></li>
            {/each}
          </ul>
        {/if}
        {#each personality as entry (entry.label)}
          <h2>{entry.label}</h2>
          <p class="pre">{entry.value}</p>
        {/each}
      </div>
    </div>
  </div>

  {#if looks}
    <h2>{t.appearance}</h2>
    <p class="pre">{looks}</p>
  {/if}

  {#if people.length || pictures.symbol}
    <div class="people" class:alone={people.length < 2} class:marked={pictures.symbol}>
      {#each people as group (group.label)}
        {const names = $derived(listedNames(group.value))}
        <div>
          <h2>{group.label}</h2>
          {#if names}
            <ul>
              {#each names as person, i (i)}<li><b>{person.name}</b> {person.note}</li>{/each}
            </ul>
          {:else}<p class="pre">{group.value}</p>{/if}
        </div>
      {/each}
      {#if pictures.symbol}<div class="symbol" {@attach put(pictures.symbol)}></div>{/if}
    </div>
  {/if}

  {#if story.length}
    <h2>{t.backstory}</h2>
    <div class="flow story">
      {#each story as paragraph, i (i)}<p class="pre">{paragraph}</p>{/each}
    </div>
  {/if}
</section>

<style>
  .top.pictured {
    display: grid;
    grid-template-columns: 52mm 1fr;
    gap: 7mm;
  }

  .portrait {
    height: 52mm;
  }

  h2:not(.part-title) {
    margin-top: 3.5mm;
  }

  .top h2:first-child {
    margin-top: 0;
  }

  .pre {
    white-space: pre-line;
  }

  .facts {
    columns: 2;
    column-gap: 7mm;
  }

  .facts li {
    display: flex;
    gap: 1mm;
    align-items: baseline;
    padding: 0.6mm 0;
    break-inside: avoid;
  }

  .people {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: 7mm;
  }

  .people.alone {
    grid-template-columns: 1fr;
  }

  /* The organisation's symbol at the end of the row. */
  .people.marked {
    grid-template-columns: 2fr 1fr 28mm;
  }

  .people.alone.marked {
    grid-template-columns: 1fr 28mm;
  }

  /* Names, one per line on the sheet, need a third of the width at most. */
  .people > :first-child ul {
    columns: 2;
    column-gap: 7mm;
  }

  .people.alone ul {
    columns: 3;
  }

  .people li {
    padding: 0.25mm 0;
    break-inside: avoid;
  }

  .symbol {
    width: 28mm;
    margin-top: 3.5mm;
  }

  .symbol :global(img) {
    display: block;
    width: 100%;
  }

  .story p {
    margin-bottom: 1.6mm;
    line-height: 1.32;
    orphans: 2;
    widows: 2;
  }
</style>
