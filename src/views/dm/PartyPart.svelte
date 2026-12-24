<!--
  The Party tab of the page about a campaign: its characters, from one of the sync service's campaigns this game master
  leads, typed in, or both, and how a new encounter starts.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { withNames, withOut, withoutName, withSync, type DmCampaign, type PartyStart } from '../../dm/campaign.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import RadioList from '../RadioList.svelte';
  import TypeNames from './TypeNames.svelte';

  interface Props {
    campaign: DmCampaign;
    /** The sync service's campaigns; null where the app has none (tests). */
    campaigns?: CampaignList | null;
    /** Whether this copy of the app has a sync service, also before there is a code for it. */
    syncHere?: boolean;
    d: DmTexts;
  }

  let { campaign, campaigns = null, syncHere = false, d }: Props = $props();
  let party: HTMLElement | undefined = $state();
  let names: TypeNames | undefined = $state();

  /** Opens the box for the characters' names. */
  export const nameParty = () => names?.open();

  const starts: { value: PartyStart; title: string; line: string }[] = $derived([
    { value: 'all', title: d.startAll, line: d.startAllLine },
    { value: 'none', title: d.startNone, line: d.startNoneLine },
  ]);

  const members = $derived(syncParty.members(campaign));
  /** The campaigns whose characters the service names; one from before it did that offers none. */
  const led = $derived((campaigns?.list ?? []).filter((one) => one.leads && one.characters));
  const linked = $derived(led.find((one) => one.id === campaign.sync?.id));
  /** What "Take them from" offers: the one in use stays in the list while the service can't be asked. */
  const sources = $derived([
    ...led.map(({ id, name }) => ({ id, name })),
    ...(campaign.sync && !linked ? [{ id: campaign.sync.id, name: campaign.sync.name }] : []),
  ]);
  /** Why the names from Sync may be old; '' while they are fresh. */
  const stale = $derived.by(() => {
    if (!campaign.sync || linked || campaigns?.status === 'loading') return '';
    if (!campaigns || campaigns.status === 'off') return d.syncOff;
    // Led, but without names: a service from before it sent them.
    const leads = campaigns.named(campaign.sync.id)?.leads;
    return campaigns.status === 'ready' && !leads ? d.syncNotLed : d.syncStale;
  });

  /** Where names can come from besides typing them, by what this device can do about it; '' while that isn't known. */
  const hint = $derived.by(() => {
    if (campaign.sync) return d.syncHint;
    if (sources.length) return d.partyPick;
    if (!campaigns || !syncHere) return d.partyHint;
    if (campaigns.status === 'off') return d.partyCode;
    if (campaigns.status !== 'ready') return '';
    // Led, but without names: a service from before it sent them.
    return campaigns.list?.some((one) => one.leads) ? d.partyHint : d.partyLead;
  });

  function takeFrom(value: string) {
    const source = sources.find((one) => String(one.id) === value) ?? null;
    void encounters.changeCampaign(campaign.id, (now) => withSync(now, source));
  }

  const setOut = (name: string, out: boolean) =>
    encounters.changeCampaign(campaign.id, (now) => withOut(now, name, out));

  /** The row goes with the name: the focus moves to the next name's ×, or to "+ Type a name" after the last. */
  async function takeOut(name: string, at: number) {
    void encounters.changeCampaign(campaign.id, (now) => withoutName(now, name));
    await tick();
    const left = [...(party?.querySelectorAll<HTMLElement>('li button') ?? [])];
    (left[at] ?? left.at(-1) ?? party?.querySelector<HTMLElement>('button'))?.focus();
  }
</script>

<section class="panel party" aria-labelledby="dm-party">
  <div class="who" bind:this={party}>
    <TypeNames
      bind:this={names}
      title={d.characters}
      titleId="dm-party"
      {d}
      onadd={(typed) => encounters.changeCampaign(campaign.id, (now) => withNames(now, typed))}
    />
    {#if sources.length}
      <label class="from">
        <span>{d.takeFrom}</span>
        <select value={String(campaign.sync?.id ?? '')} onchange={(event) => takeFrom(event.currentTarget.value)}>
          <option value="">{d.onlyTyped}</option>
          {#each sources as source (source.id)}
            <option value={String(source.id)}>{fill(d.fromSync, { campaign: source.name })}</option>
          {/each}
        </select>
      </label>
    {/if}
    {#if members.length}
      <ul>
        {#each members as { name, player, out }, at (name)}
          <li class={{ gone: out }}>
            <span class="member">
              <b>{name}</b>
              {#if player}<small>{out ? d.notInParty : fill(d.playedBy, { player })}</small>{/if}
            </span>
            {#if player === null}
              <button
                type="button"
                class="boxed out"
                aria-label={fill(d.removeNamed, { name })}
                onclick={() => takeOut(name, at)}
              >
                ×
              </button>
            {:else}
              <!-- The row stays: Sync would bring the name back anyway, and here it can be let in again. -->
              <button
                type="button"
                class={out ? 'back' : 'boxed out'}
                aria-label={fill(out ? d.backInNamed : d.removeNamed, { name })}
                onclick={() => setOut(name, !out)}
              >
                {out ? d.backIn : '×'}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="hint">{campaign.sync ? d.syncEmpty : d.partyNone}</p>
    {/if}
    {#if stale}<p class="hint" role="status">{stale}</p>{/if}
    {#if hint}<p class="hint">{hint}</p>{/if}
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

  .member {
    display: grid;
    min-width: 0;
    padding: 0.25rem 0;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .member small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .gone b {
    color: var(--ink-muted);
    font-weight: 500;
  }

  .from {
    display: grid;
    gap: 0.25rem;
    margin-bottom: 0.5rem;
  }

  .from span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  select {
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

  .out {
    flex: none;
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  .back {
    flex: none;
  }

  .hint {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
