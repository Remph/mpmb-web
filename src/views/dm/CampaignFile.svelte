<!--
  The campaign file (M19 PR 1.5): the game master's own monsters, encounters and party in one file, saved and loaded
  from the foot of the monster list and of the encounter list. Loading adds: a monster or encounter with the same id
  replaces the one here (it is the same one, maybe newer), the rest stays. The party's names come from the file when
  it has some. Under the monster list a third button brings monsters in from Foundry VTT (PR 1.6, foundry.ts).
-->
<script lang="ts">
  import { counted, fill } from '../../i18n.ts';
  import { download } from '../../download.ts';
  import { fileName, fileText, readFile, type LoadedFile } from '../../dm/file.ts';
  import { readFoundry } from '../../dm/foundry.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    d: DmTexts;
    /** After a file was loaded, with what it held. */
    onloaded?: (loaded: LoadedFile) => void;
    /** The line on what the file holds; the monster list leaves it out, its column has no room to spare. */
    hint?: boolean;
    /** Offers "From Foundry"; called with the monsters it brought in. */
    onfoundry?: (monsters: Monster[]) => void;
  }

  let { d, onloaded, hint = true, onfoundry }: Props = $props();
  let foundryInput: HTMLInputElement | undefined = $state();

  /** What loading a file did, shown under the buttons. */
  let note = $state('');
  let input: HTMLInputElement | undefined = $state();

  const empty = $derived(!ownMonsters.list.length && !encounters.list.length && !dmSettings.current.party.length);

  function save(): void {
    const text = fileText({
      monsters: ownMonsters.list,
      encounters: encounters.list,
      party: dmSettings.current.party,
    });
    download(new Blob([text], { type: 'application/json' }), fileName());
  }

  async function load(): Promise<void> {
    const file = input?.files?.[0];
    if (!file) return;
    // A file gone from the disk since (or a drive pulled out) fails here. The input is emptied either way, or picking
    // the same file again would change nothing.
    const source = await file.text().catch(() => null);
    if (input) input.value = '';
    if (source === null) {
      note = d.fileUnread;
      return;
    }
    const loaded = readFile(source);
    if (loaded === 'notJson' || loaded === 'notOurs') {
      note = d.fileNotOurs;
      return;
    }
    if (loaded === 'newer') {
      note = d.fileNewer;
      return;
    }
    const kept = [
      loaded.monsters.length ? await ownMonsters.save(...loaded.monsters) : true,
      loaded.encounters.length ? await encounters.add(...loaded.encounters) : true,
    ].every(Boolean);
    if (loaded.party?.length) dmSettings.set({ party: loaded.party });
    const what = [
      ...(loaded.monsters.length ? [counted(d.loadedOne, d.loadedMany, loaded.monsters.length)] : []),
      ...(loaded.encounters.length
        ? [counted(d.loadedEncounterOne, d.loadedEncounterMany, loaded.encounters.length)]
        : []),
      ...(loaded.party?.length ? [fill(d.loadedParty, { names: loaded.party.join(', ') })] : []),
    ];
    const skipped = loaded.skipped ? ` ${fill(d.skipped, { count: loaded.skipped })}` : '';
    const done = what.length ? fill(d.loaded, { what: what.join(', ') }) : d.loadedNothing;
    note = kept ? `${done}${skipped}` : d.saveFailed;
    if (kept) onloaded?.(loaded);
  }

  /** Monsters from Foundry's "Export Data" files, one actor each (several files at once are fine). */
  async function loadFoundry(): Promise<void> {
    const files = [...(foundryInput?.files ?? [])];
    if (!files.length) return;
    // A file that can't be read (gone from the disk) or trips the reader counts as "not a monster": without the catch
    // the note stayed empty and the same file couldn't be picked again (the input kept its value).
    const read = await Promise.all(
      files.map(async (file) => {
        try {
          return readFoundry(await file.text());
        } catch {
          return 'notFoundry' as const;
        }
      }),
    );
    if (foundryInput) foundryInput.value = '';
    const monsters = read.flatMap((r) => (typeof r === 'string' ? [] : r.monsters));
    const skipped = read.reduce((sum, r) => sum + (typeof r === 'string' ? 1 : r.skipped), 0);
    if (!monsters.length) {
      note = d.foundryNot;
      return;
    }
    const kept = await ownMonsters.save(...monsters);
    const names = monsters.map((m) => m.name).join(', ');
    const extra = skipped ? ` ${fill(d.foundrySkipped, { count: skipped })}` : '';
    note = kept ? `${fill(d.foundryLoaded, { names })}${extra}` : d.saveFailed;
    if (kept) onfoundry?.(monsters);
  }
</script>

<div class="files">
  <button type="button" class="quiet" disabled={empty} onclick={save}>{d.saveFile}</button>
  <button type="button" class="quiet" onclick={() => input?.click()}>{d.loadFile}</button>
  <input
    bind:this={input}
    class="hidden"
    type="file"
    accept=".json,application/json"
    tabindex="-1"
    aria-hidden="true"
    onchange={load}
  />
  {#if onfoundry}
    <button type="button" class="quiet" onclick={() => foundryInput?.click()}>{d.foundryButton}</button>
    <input
      bind:this={foundryInput}
      class="hidden"
      type="file"
      multiple
      accept=".json,application/json"
      tabindex="-1"
      aria-hidden="true"
      onchange={loadFoundry}
    />
  {/if}
</div>
{#if hint}<p class="hint">{d.fileHint}</p>{/if}
{#if note}<p class="note" role="status">{note}</p>{/if}

<style>
  .files {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.375rem;
    padding-top: 0.375rem;
    border-top: 1px solid var(--line);
  }

  .files button {
    padding: 0 0.625rem;
    color: var(--accent);
    font-weight: 600;
  }

  .hidden {
    display: none;
  }

  .hint,
  .note {
    margin: 0.25rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
