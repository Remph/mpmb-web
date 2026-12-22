<!--
  The Session place: which campaign is open (switch, add, load from a file) on the left, and what it is about on the
  right: its name, its party and how a new encounter starts. Every change is kept at once, the name a moment after the
  last key (typed.svelte.ts).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { counted, fill } from '../../i18n.ts';
  import { campaignName, withNames, withoutName, type DmCampaign, type PartyStart } from '../../dm/campaign.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { savesTyped, typing } from '../../typed.svelte.ts';
  import RadioList from '../RadioList.svelte';
  import CampaignFile from './CampaignFile.svelte';
  import TypeNames from './TypeNames.svelte';

  interface Props {
    d: DmTexts;
  }

  let { d }: Props = $props();

  const campaign = $derived(encounters.campaign);
  /** The campaign asked about before it is deleted. */
  let deleting: string | null = $state(null);
  let nameBox: HTMLInputElement | undefined = $state();
  let party: HTMLElement | undefined = $state();

  const starts: { value: PartyStart; title: string; line: string }[] = $derived([
    { value: 'all', title: d.startAll, line: d.startAllLine },
    { value: 'none', title: d.startNone, line: d.startNoneLine },
  ]);

  /*
   * A tap on a button or the select leaves the cursor in the box on an iPad. A name still waiting there is saved before
   * the campaigns change: saved as its box goes away, it would write the list from before the change back.
   */
  function show(id: string) {
    typing.flush();
    deleting = null;
    encounters.open(id);
  }

  /** A new campaign opens with its name ready to be typed over. */
  async function create() {
    typing.flush();
    deleting = null;
    void encounters.addCampaign(d.newCampaign);
    await tick();
    nameBox?.focus();
    nameBox?.select();
  }

  /** The row goes with the name: the focus moves to the next name's ×, or to "+ Type a name" after the last. */
  async function takeOut(id: string, name: string, at: number) {
    void encounters.changeCampaign(id, (now) => withoutName(now, name));
    await tick();
    const left = [...(party?.querySelectorAll<HTMLElement>('.out') ?? [])];
    (left[at] ?? left.at(-1) ?? party?.querySelector<HTMLElement>('button'))?.focus();
  }

  /** What goes with a campaign; nothing to name for an empty one. */
  function askFor(asked: DmCampaign): string {
    const name = campaignName(asked, d);
    const count = encounters.of(asked.id).length;
    const what = [
      ...(asked.party.length ? [fill(d.loadedParty, { names: asked.party.join(', ') })] : []),
      ...(count ? [counted(d.loadedEncounterOne, d.loadedEncounterMany, count)] : []),
    ];
    return what.length ? fill(d.deleteCampaignAsk, { name, what: what.join(', ') }) : fill(d.deleteAsk, { name });
  }

  function remove(id: string) {
    typing.flush();
    deleting = null;
    void encounters.removeCampaign(id);
  }
</script>

{#if campaign}
  <div class="session">
    <section class="panel">
      <div class="head">
        <label for="dm-campaign">{d.campaign}</label>
        <button type="button" class="add" onclick={create}>{d.addCampaign}</button>
      </div>
      <select id="dm-campaign" value={campaign.id} onchange={(event) => show(event.currentTarget.value)}>
        {#each encounters.campaigns as one (one.id)}
          <option value={one.id}>{campaignName(one, d)}</option>
        {/each}
      </select>
      <CampaignFile {d} />
    </section>

    <!-- Drawn afresh for another campaign and after a file: a name half typed belongs to the campaign it was typed in. -->
    {#key `${campaign.id}:${encounters.loads}`}
      {@const id = campaign.id}
      <div class="main">
        <section class="panel title">
          <h2>{d.aboutCampaign}</h2>
          <label>
            <span>{d.name}</span>
            <input
              bind:this={nameBox}
              autocomplete="off"
              spellcheck="false"
              placeholder={d.unnamedCampaign}
              {@attach savesTyped(
                () => encounters.campaigns.find((c) => c.id === id)?.name ?? '',
                (text) => void encounters.changeCampaign(id, (now) => ({ ...now, name: text.trim() })),
              )}
            />
          </label>
        </section>

        <section class="panel party" aria-labelledby="dm-party">
          <div class="who" bind:this={party}>
            <TypeNames
              title={d.characters}
              titleId="dm-party"
              {d}
              onadd={(typed) => encounters.changeCampaign(id, (now) => withNames(now, typed))}
            />
            {#if campaign.party.length}
              <ul>
                {#each campaign.party as name, at (name)}
                  <li>
                    <b>{name}</b>
                    <button
                      type="button"
                      class="out"
                      aria-label={fill(d.removeNamed, { name })}
                      onclick={() => takeOut(id, name, at)}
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
              onpick={(start) => encounters.changeCampaign(id, (now) => ({ ...now, start }))}
            />
            <p class="hint">{d.startHint}</p>
          </div>
        </section>

        <div class="foot">
          {#if deleting === id}
            <p role="alert">{askFor(campaign)}</p>
            <button type="button" class="danger" onclick={() => remove(id)}>{d.delete}</button>
            <button type="button" onclick={() => (deleting = null)}>{d.keep}</button>
          {:else}
            <button type="button" class="quiet" onclick={() => (deleting = id)}>{d.deleteCampaign}</button>
          {/if}
        </div>
      </div>
    {/key}
  </div>
{/if}

<style>
  .session {
    display: grid;
    grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  .main {
    display: grid;
    gap: 0.625rem;
    min-width: 0;
  }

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

  /* Upright iPads: the campaign over what it is about, not beside it. */
  @media (width < 1000px) {
    .session {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (width < 700px) {
    .party {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h2 {
    margin: 0 0 0.375rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .head label,
  .title span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .title label {
    display: grid;
    gap: 0.125rem;
  }

  .add {
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-weight: 700;
  }

  select,
  input {
    width: 100%;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  .title input {
    font-size: 1.375rem;
    font-weight: 800;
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

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .foot p {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
</style>
