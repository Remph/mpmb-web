<!--
  The campaign file: the open campaign with its encounters and sessions, and the own monsters, saved and loaded from the
  foot of the campaign's page, the encounter list and the monster list. Loading adds: a campaign, monster, encounter or
  session with the same id replaces the one here (it is the same one, newer or older: LoadFileWindow asks when they
  differ), the rest stays. Under the monster
  list a third button brings monsters in from Foundry VTT (foundry.ts). A line says when the campaign was last saved as a
  file; in the Session place it also reminds the game master to save one (file-saves.ts).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { counted, fill } from '../../i18n.ts';
  import { download } from '../../download.ts';
  import { campaignName, isUntouched } from '../../dm/campaign.ts';
  import { fileName, fileText, readFile, type LoadedFile } from '../../dm/file.ts';
  import {
    changesIn,
    holdsMore,
    isEmpty,
    joinedWith,
    withoutMonsters,
    type FileChanges,
  } from '../../dm/file-changes.ts';
  import { daysAgo, fileDue } from '../../dm/file-saves.ts';
  import { readFoundry } from '../../dm/foundry.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmHref, dmPlace } from '../../dm/route.ts';
  import { isAbout, momentText } from '../../dm/session.ts';
  import { DM_SETTINGS_KEY } from '../../dm/settings.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { safeReload } from '../../reload.svelte.ts';
  import { typing } from '../../typed.svelte.ts';
  import { goOnFrom } from './go-on.ts';
  import LoadFileWindow from './LoadFileWindow.svelte';

  interface Props {
    d: DmTexts;
    locale: string;
    /** After a file was loaded, with what it held. */
    onloaded?: (loaded: LoadedFile) => void;
    /** The line on what the file holds; the monster list leaves it out, its column has no room to spare. */
    hint?: boolean;
    /** Whether "Save the campaign" stands out once it is time for a file: only where no other button is filled. */
    remind?: boolean;
    /**
     * Offers "From Foundry"; called with the monsters it brought in and the way to another page: one that goes only if
     * the player is still on the page where the files were picked (go-on.ts).
     */
    onfoundry?: (monsters: Monster[], goOn: (to: string) => boolean) => void;
  }

  let { d, locale, onloaded, hint = true, remind = false, onfoundry }: Props = $props();
  let foundryInput: HTMLInputElement | undefined = $state();

  /** What loading a file did, shown under the buttons. */
  let note = $state('');
  let input: HTMLInputElement | undefined = $state();

  const campaign = $derived(encounters.campaign);
  const empty = $derived(
    !campaign || (!ownMonsters.list.length && isUntouched(campaign, encounters.list, encounters.sessions)),
  );

  const last = $derived(campaign && dmSettings.current.files[campaign.id]);
  /** Asked again when the page comes back into view: on a tablet it can stay open for days. */
  let now = $state.raw(new Date());
  const savedLine = $derived(last ? fill(d.fileSaved, { when: daysAgo(last.saved, locale, now) }) : d.fileSavedNever);
  const due = $derived(remind && !empty && campaign !== undefined && fileDue(campaign, last, now));

  /** As of now, and with what another tab saved or changed while this line wasn't on screen. */
  function refresh() {
    now = new Date();
    dmSettings.followFiles();
  }
  onMount(refresh);

  /** What the own monsters and their pictures couldn't be read, by name; tried once more first. */
  async function unread(): Promise<string[]> {
    if (!ownMonsters.read) await ownMonsters.load();
    if (!monsterPictures.read) await monsterPictures.load();
    return [...(ownMonsters.read ? [] : [d.savedMonsters]), ...(monsterPictures.read ? [] : [d.savedPictures])];
  }

  async function save(): Promise<void> {
    // A tap on a button leaves the cursor in the box on an iPad: what was just typed belongs in the file too.
    typing.flush();
    // Only waited for when something wasn't read: a browser may refuse a download that comes long after the tap.
    const missing = ownMonsters.read && monsterPictures.read ? [] : await unread();
    if (!campaign) return;
    const text = fileText(campaign, encounters.list, encounters.sessions, ownMonsters.list, monsterPictures.all, [
      ...syncParty.cast(campaign.sync?.id),
    ]);
    download(new Blob([text], { type: 'application/json' }), fileName(campaign.name));
    if (!missing.length) dmSettings.savedAsFile(campaign.id, { saved: new Date().toISOString(), changed: false });
    note = missing.length ? fill(d.savedWithout, { what: missing.join(', ') }) : '';
  }

  /** A file that would replace something different, until the game master says what to do. */
  let asked = $state.raw<{ name: string; file: LoadedFile; changes: FileChanges } | null>(null);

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
    note = '';
    // Compared with what is here by now: all of it read, and with what is still being typed.
    if (!encounters.ready) await encounters.load();
    if ((loaded.monsters.length || Object.keys(loaded.pictures).length) && (await unread()).length) {
      note = d.saveFailed;
      return;
    }
    typing.flush();
    const here = { ...encounters.here(), monsters: $state.snapshot(ownMonsters.list), pictures: monsterPictures.all };
    const changes = changesIn(loaded, joinedWith(loaded, here), here);
    if (isEmpty(changes)) await safeReload.during(take(loaded));
    else asked = { name: file.name, file: loaded, changes };
  }

  async function answer(keep: boolean): Promise<void> {
    if (!asked) return;
    const { file, changes } = asked;
    asked = null;
    const ids = changes.monsters.map(({ id }) => id);
    await safeReload.during(take(keep ? withoutMonsters(file, ids) : file));
  }

  /** Adds what a file holds to what is here, and says what that was. */
  async function take(loaded: LoadedFile): Promise<void> {
    const kept = [
      loaded.monsters.length ? await ownMonsters.save(...loaded.monsters) : true,
      loaded.campaign || loaded.encounters.length || loaded.sessions.length || loaded.party?.length
        ? await encounters.addFile(loaded)
        : true,
      Object.keys(loaded.pictures).length ? await monsterPictures.set(loaded.pictures) : true,
    ].every(Boolean);
    if (loaded.campaign?.sync) syncParty.fill(loaded.campaign.sync.id, loaded.characters);
    const sessions = loaded.sessions.filter((session) => !isAbout(session)).length;
    const what = [
      ...(loaded.campaign ? [fill(d.loadedCampaign, { name: campaignName(loaded.campaign, d) })] : []),
      ...(loaded.monsters.length ? [counted(d.loadedOne, d.loadedMany, loaded.monsters.length)] : []),
      ...(loaded.encounters.length
        ? [counted(d.loadedEncounterOne, d.loadedEncounterMany, loaded.encounters.length)]
        : []),
      ...(sessions ? [counted(d.sessionOne, d.sessionMany, sessions)] : []),
      ...(loaded.party?.length ? [fill(d.loadedParty, { names: loaded.party.join(', ') })] : []),
    ];
    const skipped = [
      ...(loaded.skipped ? [counted(d.skippedOne, d.skippedMany, loaded.skipped)] : []),
      ...(loaded.cut ? [d.fileCut] : []),
    ];
    const done = what.length ? fill(d.loaded, { what: what.join(', ') }) : d.loadedNothing;
    note = kept ? [done, ...skipped].join(' ') : d.saveFailed;
    if (!kept) return;
    if (loaded.campaign) {
      const { id } = loaded.campaign;
      const here = { ...encounters.here(), monsters: ownMonsters.list, pictures: monsterPictures.all };
      if (loaded.saved) dmSettings.savedAsFile(id, { saved: loaded.saved, changed: holdsMore(loaded, id, here) });
      leaveOthers(id);
    }
    onloaded?.(loaded);
  }

  /**
   * The file's campaign is open now: an encounter or a session of another one doesn't belong beside it, and a reload
   * there would open that other campaign again. Asked of the address as it is by now, because the player can have
   * gone to another page while the file was read.
   */
  function leaveOthers(id: string): void {
    if (encounters.campaign?.id !== id) return;
    const at = dmPlace(location.hash);
    const other = (item: { campaignId: string } | undefined) => item !== undefined && item.campaignId !== id;
    if (at?.place === 'encounters' && other(encounters.list.find((e) => e.id === at.id))) {
      location.hash = dmHref({ place: 'encounters', id: null });
    } else if (at?.place === 'session' && other(encounters.sessions.find((s) => s.id === at.session))) {
      location.hash = dmHref({ place: 'session', session: null, part: null });
    }
  }

  /** Monsters from Foundry's "Export Data" files, one actor each (several files at once are fine). */
  async function loadFoundry(): Promise<void> {
    const files = [...(foundryInput?.files ?? [])];
    if (!files.length) return;
    const goOn = goOnFrom();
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
    const extra = skipped ? ` ${counted(d.foundrySkippedOne, d.foundrySkippedMany, skipped)}` : '';
    note = kept ? `${fill(d.foundryLoaded, { names })}${extra}` : d.saveFailed;
    if (kept) onfoundry?.(monsters, goOn);
  }
</script>

<svelte:window
  onstorage={({ key }) => {
    if (key === DM_SETTINGS_KEY) dmSettings.followFiles();
  }}
/>

<svelte:document onvisibilitychange={refresh} />

<div class="files">
  <button type="button" class={{ primary: due }} disabled={empty} onclick={save}>{d.saveFile}</button>
  <button type="button" onclick={() => input?.click()}>{d.loadFile}</button>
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
    <button type="button" onclick={() => foundryInput?.click()}>{d.foundryButton}</button>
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
{#if !empty}
  <p class="last">
    {#if due}<strong>{savedLine}</strong> {last ? d.fileDue : d.fileDueNever}{:else}{savedLine}{/if}
  </p>
{/if}
{#if hint && !due}<p class="hint">{d.fileHint}</p>{/if}
{#if note}<p class="note" role="status">{note}</p>{/if}

{#if asked}
  <LoadFileWindow
    file={asked.name}
    when={asked.file.saved ? momentText(asked.file.saved, locale) : ''}
    changes={asked.changes}
    onload={(keep) => void answer(keep)}
    onclose={() => {
      asked = null;
      note = d.notLoaded;
    }}
    {d}
  />
{/if}

<style>
  .files {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.375rem;
    padding-top: 0.375rem;
    border-top: 1px solid var(--line);
  }

  .files button:not(.primary) {
    padding: 0 0.625rem;
  }

  .hidden {
    display: none;
  }

  .last,
  .hint,
  .note {
    margin: 0.25rem 0 0;
    font-size: 0.875rem;
  }

  .hint,
  .note {
    color: var(--ink-muted);
  }
</style>
