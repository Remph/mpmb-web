<!--
  MPMB's feature text with its marks (**bold**, #bold#, *italic*), one paragraph per line, its tab tables as
  tables. Like the 2024 sheet, a feature's name stands out in the accent colour, its source is quieter and
  its uses are bold, with a dot for each one that can be counted; a line that is all bold (a class, a species) is a
  heading. MPMB's note to use the PDF's "Choose Feature" button becomes a link to the Build screen's Choices step,
  where the app has it. Empty lines are dropped, except in notes (`gaps`), where a player's empty line becomes a gap.
-->
<script lang="ts">
  import { pointsToChooseFeature, splitAtChooseButton } from '../../build/choose-link.ts';
  import { cutLinks, linkPieces } from '../../play/links.ts';
  import { actionPieces } from '../../play/action-words.ts';
  import { namedLines, textBlocks, withTables } from '../../play/text-blocks.ts';
  import type { TextBlock, TextLine } from '../../play/text-blocks.ts';
  import { usageCount } from '../../play/usage-count.ts';

  interface Props {
    text: string;
    /** Where a feature's choice is made (by the feature's name), and the link's text; null: no links. */
    choose?: { href: (feature: string) => string; label: string } | null;
    /** Show an empty line (or several) as a gap: for notes the player wrote. */
    gaps?: boolean;
    /** On paper: names go without MPMB's ◆ and sources without their brackets (the letters set them apart), the words
     *  of a turn ("Bonus Action") get the colour of their kind (.act), and MPMB's usage note that points at the PDF's
     *  "Choose Feature" button, which means nothing there, is left out. */
    paper?: boolean;
    /** Web addresses become links that open in a new tab: for a game master's notes. */
    links?: boolean;
  }

  let { text, choose = null, gaps = false, paper = false, links = false }: Props = $props();
  const cut = $derived(links ? cutLinks(text) : { text, links: [] });
  const blocks = $derived(textBlocks(paper ? namedLines(cut.text) : cut.text, gaps));
</script>

{#snippet words(text: string)}
  {#each linkPieces(text, cut.links) as piece, i (i)}{#if typeof piece === 'string'}{piece}{:else}<a
        class={['web', { address: !piece.named }]}
        href={piece.href}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>{piece.text}</span>
      </a>{/if}{/each}
{/snippet}

{#snippet lineOf({ line, gap, feature }: TextLine)}
  {#if 'heading' in line}
    <h3 class={{ gap }}>{@render words(line.heading)}</h3>
  {:else}
    <p class={{ gap }}>
      {#each line.runs as run, j (j)}
        {#if run.role === 'usage' && paper && pointsToChooseFeature(run.text)}{:else if run.role === 'usage' && choose && pointsToChooseFeature(run.text)}<a
            class="usage choose"
            href={choose.href(feature)}
          >
            {choose.label}
          </a>{:else if run.role === 'name'}<b class="name">
            {@render words(paper ? run.text.replace(/^◆\s*/, '') : run.text)}
          </b>{:else if run.role === 'usage'}{const uses = $derived(paper ? null : usageCount(run.text))}<span
            class="usage"
          >
            {#if uses}{@render words(uses.before)}<span class="sr">{uses.count}×</span><span
                class="dots"
                aria-hidden="true"
              >
                {#each { length: uses.count } as _, n (n)}<i></i>{/each}
              </span>{' '}{@render words(uses.after)}{:else}{@render words(run.text)}{/if}
          </span>{:else if run.role === 'source'}<span class="source">
            {@render words(paper ? run.text.replace(/^\(|\)(?=[.,;:]?$)/g, '') : run.text)}
          </span>{:else if run.bold}<b>
            {@render words(run.text)}
          </b>{:else if run.italic}<i>
            {@render words(run.text)}
          </i>{:else if choose}{#each splitAtChooseButton(run.text) as part, k (k)}{#if k % 2}<a
                class="inline"
                href={choose.href(feature)}
              >
                {choose.label}
              </a>{:else}{part}{/if}{/each}{:else if paper}{#each actionPieces(run.text) as piece, k (k)}{#if piece.kind}<b
                class="act {piece.kind}"
              >
                {piece.text}
              </b>{:else}{piece.text}{/if}{/each}{:else}{@render words(run.text)}{/if}
      {/each}
    </p>
  {/if}
{/snippet}

{#snippet blockOf(block: TextBlock)}
  {#if block.kind === 'table'}
    <!-- MPMB's tab table (a magic item's levers, a staff's charges): its own columns, like the PDF's tab stops. -->
    <table class={['tabs', { gap: block.gap }]}>
      <tbody>
        {#each block.rows as row, r (r)}
          <tr>
            {#each row as cell, c (c)}
              <td>
                {#each cell as run, k (k)}{#if run.bold}<b>{@render words(run.text)}</b>{:else if run.italic}<i>
                      {@render words(run.text)}
                    </i>{:else}{@render words(run.text)}{/if}{/each}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {:else if block.lines.length === 1 && block.lines[0]}
    {@render lineOf(block.lines[0])}
  {:else}
    <!-- A heading or a feature's name with the line after it: a column or page never ends between them. -->
    <div class="keep">
      {#each block.lines as line, j (j)}{@render lineOf(line)}{/each}
    </div>
  {/if}
{/snippet}

{#if paper}
  {#each withTables(blocks) as group, i (i)}
    {#if group.length > 1}
      <div class="keep">
        {#each group as block, k (k)}{@render blockOf(block)}{/each}
      </div>
    {:else if group[0]}{@render blockOf(group[0])}{/if}
  {/each}
{:else}
  {#each blocks as block, i (i)}{@render blockOf(block)}{/each}
{/if}

<style>
  p {
    margin: 0 0 0.375rem;
    max-width: 70ch;
  }

  h3 {
    margin: 0.75rem 0 0.5rem;
    padding-bottom: 0.25rem;
    border-bottom: 2px solid var(--accent);
    font-size: 1.0625rem;
    font-weight: 800;
  }

  h3:first-child,
  .keep:first-child > h3:first-child {
    margin-top: 0;
  }

  .keep {
    break-inside: avoid;
  }

  .tabs {
    max-width: 70ch;
    margin: 0 0 0.375rem;
    border-collapse: collapse;
  }

  .tabs td {
    padding: 0.125rem 0.75rem 0.125rem 0;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
    /* A long word in a cell must not widen the page on a phone. */
    overflow-wrap: anywhere;
  }

  .tabs tr {
    break-inside: avoid;
  }

  /* About one empty line of the text's own size, where the player left one (margins collapse with the
     line above's, so this is the whole gap). */
  .gap {
    margin-top: 1.25em;
  }

  .name {
    color: var(--accent);
    font-weight: 800;
  }

  .source {
    margin-left: 0.25rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .usage {
    margin-left: 0.25rem;
    font-size: 0.875rem;
    font-weight: 700;
  }

  /* As on the spell slots: one dot per use. */
  .dots {
    display: inline-flex;
    gap: 0.1875rem;
  }

  .dots i {
    width: 0.625rem;
    height: 0.625rem;
    border-radius: 50%;
    background: var(--accent);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* The tap area reaches above and below the line to 44 px: a block of its own, so the link never splits over two lines. */
  .choose {
    display: inline-block;
    position: relative;
    color: var(--accent);
    text-underline-offset: 0.1875rem;
  }

  .choose::after {
    content: '';
    position: absolute;
    inset: -0.75rem -0.25rem;
  }

  /* A web address in the notes. The tap area reaches above and below the line to 44 px, and the words lie over the tap
     area of a link in the next line. */
  .web {
    display: inline-block;
    position: relative;
    max-width: 100%;
    color: var(--accent);
    text-underline-offset: 0.1875rem;
    vertical-align: bottom;
  }

  .web::after {
    content: '';
    position: absolute;
    inset: -0.625rem 0;
  }

  .web span {
    position: relative;
    z-index: 1;
  }

  /* An address is long and says little after its first words: one line, cut with an ellipsis. */
  .address {
    max-width: min(100%, 24rem);
  }

  .address span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* MPMB's mention of the PDF's "Choose Feature" button, as a link in the running text. */
  .inline {
    color: var(--accent);
    font-weight: 700;
  }
</style>
