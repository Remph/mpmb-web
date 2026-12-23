<!--
  The Party tab of the page about a campaign: its characters' names, typed in, and how a new encounter starts.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { withNames, withoutName, type DmCampaign, type PartyStart } from '../../dm/campaign.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import RadioList from '../RadioList.svelte';
  import TypeNames from './TypeNames.svelte';

  interface Props {
    campaign: DmCampaign;
    d: DmTexts;
  }

  let { campaign, d }: Props = $props();
  let party: HTMLElement | undefined = $state();

  const starts: { value: PartyStart; title: string; line: string }[] = $derived([
    { value: 'all', title: d.startAll, line: d.startAllLine },
    { value: 'none', title: d.startNone, line: d.startNoneLine },
  ]);

  /** The row goes with the name: the focus moves to the next name's ×, or to "+ Type a name" after the last. */
  async function takeOut(name: string, at: number) {
    void encounters.changeCampaign(campaign.id, (now) => withoutName(now, name));
    await tick();
    const left = [...(party?.querySelectorAll<HTMLElement>('.out') ?? [])];
    (left[at] ?? left.at(-1) ?? party?.querySelector<HTMLElement>('button'))?.focus();
  }
</script>

<section class="panel party" aria-labelledby="dm-party">
  <div class="who" bind:this={party}>
    <TypeNames
      title={d.characters}
      titleId="dm-party"
      {d}
      onadd={(typed) => encounters.changeCampaign(campaign.id, (now) => withNames(now, typed))}
    />
    {#if campaign.party.length}
      <ul>
        {#each campaign.party as name, at (name)}
          <li>
            <b>{name}</b>
            <button
              type="button"
              class="boxed out"
              aria-label={fill(d.removeNamed, { name })}
              onclick={() => takeOut(name, at)}
            >
              ×
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="hint">{d.partyNone}</p>
    {/if}
    <p class="hint">{d.partyHint}</p>
  </div>
  <div>
    <RadioList
      legend={d.startsWith}
      name="dm-party-start"
      options={starts}
      value={campaign.start}
      onpick={(start) => encounters.changeCampaign(campaign.id, (now) => ({ ...now, start }))}
    />
    <p class="hint">{d.startHint}</p>
  </div>
</section>

<style>
  .panel,
  .who {
    min-width: 0;
    margin: 0;
  }

  .party {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: 1rem 2rem;
    align-items: start;
  }

  @media (width < 700px) {
    .party {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 3rem;
    border-top: 1px solid var(--line);
  }

  li b {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .out {
    flex: none;
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  .hint {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
