<!--
  The encounters of the open campaign: the list on the left, the one open on the right. It shows the challenge ratings
  and no XP: meant for groups that level by milestones.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { newEncounter } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import CampaignFile from './CampaignFile.svelte';
  import type { Monster } from '../../dm/monster.ts';
  import { dmHref } from '../../dm/route.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { Texts } from '../../i18n.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import EncounterEditor from './EncounterEditor.svelte';
  import { goOnFrom } from './go-on.ts';

  interface Props {
    monsters: Monster[];
    find: (id: string) => Monster | undefined;
    picked: string | null;
    /** For the loot fights left at their encounter; null where the app has none (tests). */
    lager?: LagerStore | null;
    offers?: OfferStore | null;
    campaigns?: CampaignList | null;
    d: DmTexts;
    t: Texts;
    locale: string;
  }

  let { monsters, find, picked, lager = null, offers = null, campaigns = null, d, t, locale }: Props = $props();

  const named = $derived(picked ? encounters.list.find((e) => e.id === picked) : undefined);
  const shown = $derived(encounters.campaign ? encounters.of(encounters.campaign.id) : []);
  /** The one in the address; without one the campaign's last looked at, else its first. */
  const open = $derived(
    named ?? (picked ? undefined : (shown.find((e) => e.id === dmSettings.current.openEncounter) ?? shown[0])),
  );
  $effect(() => {
    if (named && untrack(() => dmSettings.current.openEncounter) !== named.id)
      dmSettings.set({ openEncounter: named.id });
  });

  /**
   * An address can name an encounter of another campaign (Back after a switch, a bookmark): that campaign opens with
   * it. Only the encounter decides that, not the campaign that is open: a campaign file loaded here opens its own.
   */
  const home = $derived(named?.campaignId);
  $effect(() => {
    const id = home;
    if (id) untrack(() => encounters.campaign?.id !== id && encounters.open(id));
  });

  const count = (n: number) => (n === 1 ? d.monsterOne : fill(d.monsterMany, { count: n }));

  async function create() {
    if (!encounters.campaign) return;
    const encounter = newEncounter(`enc:${crypto.randomUUID()}`, d.untitled, new Date(), encounters.campaign);
    const goOn = goOnFrom();
    encounters.fresh = encounter.id;
    await encounters.save(encounter);
    goOn(dmHref({ place: 'encounters', id: encounter.id }));
  }
</script>

<div class="encounters">
  <section class="panel list-panel" aria-labelledby="encounters-title">
    <div class="list-head">
      <h2 id="encounters-title">{d.encounters}</h2>
      <button type="button" class="plus" disabled={!encounters.campaign} onclick={create}>
        {d.newEncounterButton}
      </button>
    </div>
    {#if encounters.ready && !shown.length}
      <p class="hint">{d.noEncounters}</p>
    {/if}
    <ul class="list">
      {#each shown as encounter (encounter.id)}
        {@const total = encounter.monsters.reduce((sum, m) => sum + m.count, 0)}
        <li>
          <a
            href={dmHref({ place: 'encounters', id: encounter.id })}
            aria-current={encounter.id === open?.id ? 'page' : undefined}
          >
            <span class="name">{encounter.name}</span>
            <span class="sub">{count(total)}</span>
          </a>
        </li>
      {/each}
    </ul>
    <CampaignFile {d} {locale} />
  </section>

  {#if open}
    <!-- Drawn afresh when a campaign file is loaded too: it may have replaced this encounter (encounters.loads). -->
    {#key `${open.id}:${encounters.loads}`}
      <EncounterEditor
        encounter={open}
        campaign={encounters.campaigns.find((c) => c.id === open.campaignId)}
        {monsters}
        {find}
        {lager}
        {offers}
        {campaigns}
        {d}
        {t}
        {locale}
      />
    {/key}
  {:else if encounters.ready && picked}
    <p class="panel hint">{d.noneFound}</p>
  {/if}
</div>

<style>
  .encounters {
    display: grid;
    grid-template-columns: minmax(15rem, 22rem) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  /* Upright iPads: the list over the encounter, not beside it. */
  @media (width < 1000px) {
    .encounters {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .panel {
    min-width: 0;
    margin: 0;
  }

  .list-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  .hint {
    color: var(--ink-muted);
  }

  .list {
    margin: 0.25rem 0 0;
    padding: 2px;
    list-style: none;
  }

  .list li + li a {
    border-top-color: var(--line);
  }

  .list a {
    display: grid;
    min-height: 3.25rem;
    align-content: center;
    padding: 0.25rem 0.5rem;
    border-top: 1px solid transparent;
    color: inherit;
    text-decoration: none;
  }

  .list a:hover {
    background: var(--hover);
  }

  .list a[aria-current] {
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .list li:has(a[aria-current]) + li a {
    border-top-color: transparent;
  }

  .name {
    font-weight: 700;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .sub {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
