<!--
  Someone's first evening as game master: who plays, what they meet, at the table. The filled button is always the next
  step's; one that is done says with what. Shown until the first fight is over (first-evening.ts).
-->
<script lang="ts">
  import type { Encounter, Fight } from '../../dm/encounter.ts';
  import { nextStep } from '../../dm/first-evening.ts';
  import { dmHref } from '../../dm/route.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import DragonSlab from './DragonSlab.svelte';

  interface Props {
    /** The characters named so far. */
    party: string[];
    /** The campaign's newest encounter, and whether it has anyone to fight. */
    encounter: Encounter | undefined;
    ready: boolean;
    fight: Fight | null;
    /** Whether names can come from Sync. */
    syncHere: boolean;
    d: DmTexts;
    onname: () => void;
    onencounter: () => void;
  }

  let { party, encounter, ready, fight, syncHere, d, onname, onencounter }: Props = $props();

  const next = $derived(fight ? 3 : nextStep(party, ready));
  const encounterHref = $derived(dmHref({ place: 'encounters', id: encounter?.id ?? null }));
</script>

<DragonSlab title={d.firstTitle}>
  <p>{d.firstLead}</p>
  <ol>
    <li>
      <h3>{d.firstWho}</h3>
      {#if party.length}
        <p class="done">✓ {party.join(', ')}</p>
      {:else}
        <p>{syncHere ? d.firstWhoSync : d.firstWhoHow}</p>
        <button type="button" class={next === 1 ? 'primary' : 'flush'} onclick={onname}>{d.firstWhoButton}</button>
      {/if}
    </li>
    <li>
      <h3>{d.firstMeet}</h3>
      {#if ready && encounter}
        <p class="done">✓ {encounter.name}</p>
      {:else}
        <p>{d.firstMeetHow}</p>
        {#if encounter}
          <a class="button {next === 2 ? 'primary' : 'flush'}" href={encounterHref}>{d.toEncounter}</a>
        {:else}
          <button type="button" class={next === 2 ? 'primary' : 'flush'} onclick={onencounter}>
            {d.firstMeetButton}
          </button>
        {/if}
      {/if}
    </li>
    <li>
      <h3>{d.firstTable}</h3>
      <p>{fight ? d.firstTableRunning : d.firstTableHow}</p>
      {#if fight}
        <a class="button primary" href={dmHref({ place: 'fight' })}>{d.toFight}</a>
      {:else if ready}
        <a class="button primary" href={encounterHref}>{d.toEncounter}</a>
      {/if}
    </li>
  </ol>
</DragonSlab>

<style>
  ol {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.25rem 1.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: step;
  }

  li {
    min-width: 0;
    counter-increment: step;
  }

  h3 {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 800;
  }

  h3::before {
    content: counter(step) '. ';
  }

  li p {
    margin: 0.125rem 0 0.5rem;
    color: var(--on-fill-muted);
    overflow-wrap: anywhere;
  }

  /* As app.css has it for buttons: the words stand under the text above them. */
  a.flush {
    margin-left: calc(-0.5rem - 1px);
  }

  .done {
    color: var(--on-fill);
    font-weight: 700;
  }

  @media (width < 700px) {
    ol {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
