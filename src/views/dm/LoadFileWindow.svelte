<!--
  Before a campaign file is loaded over different things that are here: when it was saved and what it replaces. The own
  monsters belong to every campaign, so whether they are replaced too is a choice of its own, and nothing is picked for
  the game master: the file can be the older copy as well as the newer one.
-->
<script lang="ts">
  import { counted, fill } from '../../i18n.ts';
  import srdCreatures from '../../dm/data/srd-creatures.json';
  import type { FileChanges } from '../../dm/file-changes.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import RadioList from '../RadioList.svelte';

  interface Props {
    /** The file's name on this device. */
    file: string;
    /** When it was saved, in words; '' when it doesn't say. */
    when: string;
    changes: FileChanges;
    /** Loads the file; `keep`: the monsters here stay as they are. */
    onload: (keep: boolean) => void;
    onclose: () => void;
    d: DmTexts;
  }

  let { file, when, changes, onload, onclose, d }: Props = $props();

  const named = (one: string, many: string, names: readonly string[]): string[] =>
    names.length ? [`${counted(one, many, names.length)}: ${names.map((name) => name || d.untitled).join(', ')}`] : [];
  const what = $derived([
    ...(changes.campaign ? [d.replaceCampaign] : []),
    ...(changes.about ? [d.aboutCampaign] : []),
    ...named(d.sessionOne, d.sessionMany, changes.sessions),
    ...named(d.loadedEncounterOne, d.loadedEncounterMany, changes.encounters),
  ]);
  /** A monster of the free rules is here only for its picture. */
  const monsters = $derived(
    changes.monsters.map(({ id, name }) => name || (srdCreatures.find((one) => one.id === id)?.name ?? id)),
  );
  let keep = $state<boolean | undefined>(undefined);
</script>

<Modal title={d.replaceTitle} eyebrow={file} onescape={onclose} closeLabel={d.close}>
  {#if when}<p>{fill(d.replaceFrom, { date: when })}</p>{/if}
  {#if what.length}
    <p>{d.replaceWhat}</p>
    <ul>
      {#each what as line (line)}<li>{line}</li>{/each}
    </ul>
  {/if}
  {#if monsters.length}
    <RadioList
      legend={`${counted(d.replaceMonsterOne, d.replaceMonsterMany, monsters.length)}: ${monsters.join(', ')}`}
      name="file-monsters"
      options={[
        { value: true, title: d.keepMine, line: d.keepMineLine },
        { value: false, title: d.takeFile, line: d.takeFileLine },
      ]}
      value={keep}
      onpick={(value) => (keep = value)}
    />
  {/if}

  {#snippet actions()}
    <button type="button" class="quiet" onclick={onclose}>{d.cancel}</button>
    <button
      type="button"
      class="primary"
      disabled={monsters.length > 0 && keep === undefined}
      onclick={() => onload(keep ?? false)}
    >
      {d.replaceLoad}
    </button>
  {/snippet}
</Modal>

<style>
  p {
    margin: 0 0 0.5rem;
  }

  ul {
    margin: 0 0 0.75rem;
    padding-left: 1.25rem;
  }

  li {
    overflow-wrap: anywhere;
  }
</style>
