<!--
  An encounter where it is planned, in a part of a session: its name (which opens it), its monsters and "Start the
  fight", which asks for initiative right here. While its fight runs the button leads there instead.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { DmCampaign } from '../../dm/campaign.ts';
  import { playersIn } from '../../dm/campaign.ts';
  import { canStart, type Encounter, type Fight } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { hasNoOwner } from '../../dm/loot.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { dmHref } from '../../dm/route.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import InitiativeWindow from './InitiativeWindow.svelte';
  import { monstersText } from './encounter-text.ts';
  import { goOnFrom } from './go-on.ts';

  interface Props {
    encounter: Encounter;
    campaign: DmCampaign;
    find: (id: string) => Monster | undefined;
    /** Which loot of a fight that ends here is handed out; null where the app has none (tests). */
    offers?: OfferStore | null;
    d: DmTexts;
    /** Takes it out of the part; null while the part is only read. */
    onout: (() => void) | null;
  }

  let { encounter, campaign, find, offers = null, d, onout }: Props = $props();
  let starting = $state(false);

  const startable = $derived(canStart(encounter, find));
  const running = $derived(encounters.fight?.encounterId === encounter.id);
  const monsters = $derived(monstersText(encounter, find));

  async function begin(fight: Fight) {
    starting = false;
    const goOn = goOnFrom();
    await encounters.startFight(fight, (row) => hasNoOwner(row, offers));
    goOn(dmHref({ place: 'fight' }));
  }
</script>

<div class="encounter">
  <div class="what">
    <a href={dmHref({ place: 'encounters', id: encounter.id })}>{encounter.name}</a>
    <small>{monsters || d.noMonstersYet}</small>
    {#if encounters.fight && !running && startable}
      <small class="warn">{fill(d.fightRunning, { name: encounters.fight.name })}</small>
    {/if}
  </div>
  {#if running}
    <a class="button" href={dmHref({ place: 'fight' })}>{d.toFight}</a>
  {:else}
    <button type="button" disabled={!startable} onclick={() => (starting = true)}>{d.startFight}</button>
  {/if}
  {#if onout}
    <button type="button" class="boxed out" aria-label={fill(d.takeOutHere, { name: encounter.name })} onclick={onout}>
      ×
    </button>
  {/if}
</div>

{#if starting}
  <InitiativeWindow
    {encounter}
    party={playersIn(encounter, syncParty.names(campaign))}
    {find}
    {d}
    onbegin={begin}
    onclose={() => (starting = false)}
  />
{/if}

<style>
  .encounter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.25rem 0.75rem;
    margin-top: 0.5rem;
    padding: 0.375rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    background: var(--paper);
  }

  .what {
    display: grid;
    flex: 1 1 12rem;
    min-width: 0;
    padding-bottom: 0.375rem;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .what a {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    min-height: var(--tap);
    margin-bottom: -0.5rem;
    color: inherit;
    font-weight: 800;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .warn {
    color: var(--danger);
  }

  .out {
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }
</style>
