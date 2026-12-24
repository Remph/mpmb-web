<!--
  Who of the campaign's party is in an encounter: a switch for each character, the whole row to tap. A name typed here
  joins the campaign's party and is in this encounter.
-->
<script lang="ts">
  import { campaignName, isIn, withNames, withPlayers, type DmCampaign } from '../../dm/campaign.ts';
  import { partyFrom, type Encounter } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmHref } from '../../dm/route.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import SwitchTrack from '../SwitchTrack.svelte';
  import TypeNames from './TypeNames.svelte';

  interface Props {
    encounter: Encounter;
    campaign: DmCampaign;
    d: DmTexts;
  }

  let { encounter, campaign, d }: Props = $props();

  const party = $derived(syncParty.members(campaign).filter((member) => !member.out));

  const set = (names: string[], on: boolean) =>
    encounters.save({ ...encounter, party: withPlayers(encounter.party, names, on) });

  function add(typed: string) {
    void encounters.changeCampaign(campaign.id, (now) => withNames(now, typed));
    void set(partyFrom(typed), true);
  }
</script>

<TypeNames title={campaignName(campaign, d)} level="h3" {d} onadd={add} />
{#if party.length}
  <ul>
    {#each party as { name, player } (name)}
      {const on = $derived(isIn(encounter.party, name))}
      <li>
        <button type="button" role="switch" aria-checked={on} onclick={() => set([name], !on)}>
          <span class="who">
            <span class="name">{name}</span>{#if player}<small>{player}</small>{/if}
          </span>
          <SwitchTrack {on} />
        </button>
      </li>
    {/each}
  </ul>
{:else}
  <p class="hint">{campaign.sync ? d.syncEmpty : d.partyNone}</p>
{/if}
<p class="hint">
  {encounter.party.start === 'all' ? d.inFromStart : d.outFromStart}
  <a href={dmHref({ place: 'session', session: null, part: null })}>{d.changeStart}</a>
</p>

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    border-top: 1px solid var(--line);
  }

  button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    width: 100%;
    min-height: 3rem;
    padding: 0.25rem 0;
    border: 0;
    border-radius: 0;
    background: none;
    color: inherit;
    text-align: left;
  }

  /* The track keeps its width beside a long name. */
  button > :global(.track) {
    flex: none;
  }

  .who {
    display: grid;
    min-width: 0;
    line-height: 1.3;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
    overflow-wrap: anywhere;
  }

  .name {
    min-width: 0;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  [aria-checked='false'] .name {
    color: var(--ink-muted);
    font-weight: 500;
  }

  .hint {
    margin: 0.25rem 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hint a {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    color: var(--accent);
    font-weight: 700;
  }
</style>
