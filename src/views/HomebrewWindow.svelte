<!--
  The homebrew window: house rules the app can add on top of MPMB's sheet, each with an on/off switch.
  They count for this browser and stay in the app: neither the PDF export nor printing carries them. A player with
  campaigns can split them: then each campaign has a tab with its own. Opened from the start page and the play view's
  sheet menu. The list is src/homebrew/rules.ts: a new rule needs nothing here.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../i18n.ts';
  import { ruleTexts } from '../homebrew/house-rule.ts';
  import type { RulePlace } from '../homebrew/per-campaign.ts';
  import { HOUSE_RULES } from '../homebrew/rules.ts';
  import { homebrew } from '../homebrew/switches.svelte.ts';
  import type { Back } from '../popups/back.ts';
  import Modal from '../popups/Modal.svelte';
  import type { Session } from '../session.svelte.ts';
  import OnOffSwitch from './OnOffSwitch.svelte';
  import { tabInk } from './tab-ink.ts';
  import { tabPage } from './tab-page.ts';

  interface Props {
    session: Session;
    onclose: () => void;
    /** The menu it was opened from, to go back to. */
    back?: Back;
    t: Texts;
  }

  let { session, onclose, back, t }: Props = $props();

  // Read once when the window opens. Not in an $effect: refresh() reads the list it then replaces.
  void untrack(() => session.campaigns.refresh());

  const synced = $derived(session.sync.account !== null);
  const tabs = $derived<{ place: RulePlace; name: string }[]>([
    ...homebrew.campaigns.map(({ id, name }) => ({ place: id, name })),
    { place: 'none', name: t.homebrewSplitNone },
  ]);
  /** The tab tapped; before that, the open character's, or the first. */
  let picked = $state<RulePlace | null>(null);
  /** Whose rules are on screen; null for every character's. A campaign that is no longer listed loses its tab. */
  const shown = $derived.by(() => {
    if (!homebrew.split) return null;
    const wanted = picked ?? homebrew.place;
    return (tabs.find((tab) => tab.place === wanted) ?? tabs[0])?.place ?? null;
  });
</script>

<Modal title={t.homebrewTitle} onescape={onclose} closeLabel={t.close} {back} wide>
  <p class="intro">{homebrew.split ? t.homebrewSplitIntro : t.homebrewIntro}</p>
  {#if homebrew.campaigns.length}
    <div class="row split">
      <span class="text" id="homebrew-split"><b>{t.homebrewSplitTitle}</b><small>{t.homebrewSplitLine}</small></span>
      <OnOffSwitch
        on={homebrew.split}
        labelledby="homebrew-split"
        onchange={(on) => {
          picked = null;
          homebrew.setSplit(on);
        }}
        {t}
      />
    </div>
  {:else if synced && !homebrew.listed}
    <!-- The first time only, later the list is known: the rules below stay where they are when the switch comes. -->
    <div class="row split">
      <span class="text">
        <b>{t.homebrewSplitTitle}</b>
        <small role="status">
          {['offline', 'error'].includes(session.campaigns.status) ? t.campaignOffline : t.campaignLoading}
        </small>
      </span>
    </div>
  {/if}
  {#if homebrew.split}
    <div class="line-tabs" role="group" aria-label={t.homebrewSplitTitle} {@attach tabInk()}>
      {#each tabs as { place, name } (place)}
        <button type="button" aria-pressed={place === shown} onclick={() => (picked = place)}>{name}</button>
      {/each}
    </div>
  {/if}
  <div {@attach tabPage(() => ({ tab: shown ?? '' }))}>
    {#if session.current && homebrew.split}
      <!-- On every tab: with a line that comes and goes, the window changes its height and the tabs move under the finger. -->
      <p class="for">
        {fill(shown === homebrew.place ? t.homebrewSplitFor : t.homebrewSplitNotFor, {
          name: session.current.meta.name || t.unnamed,
        })}
      </p>
    {/if}
    <ul>
      {#each HOUSE_RULES as rule (rule.key)}
        {const key = $derived(rule.key)}
        {const texts = $derived(ruleTexts(rule, t))}
        {const on = $derived(homebrew.at(shown)[key])}
        <li class="row">
          <span class="text" id={`homebrew-${key}`}><b>{texts.title}</b><small>{texts.line}</small></span>
          <OnOffSwitch {on} labelledby={`homebrew-${key}`} onchange={(next) => homebrew.set(key, next, shown)} {t} />
        </li>
      {/each}
    </ul>
  </div>
  {#snippet actions()}
    <button type="button" class="primary" onclick={onclose}>{t.done}</button>
  {/snippet}
</Modal>

<style>
  .intro {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.625rem 0;
    border-top: 1px solid var(--line);
  }

  /* The switch over all the others: a gap, or the tabs, sets the rules apart from it. */
  .split {
    margin-bottom: 0.75rem;
    border-bottom: 1px solid var(--line);
  }

  /* A line stands over them already: the split's or the tabs'. */
  .split ~ div > ul > li:first-child {
    border-top: 0;
  }

  .for {
    margin: 0;
    padding: 0.625rem 0;
    border-bottom: 1px solid var(--line);
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .text {
    display: grid;
    gap: 0.125rem;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
