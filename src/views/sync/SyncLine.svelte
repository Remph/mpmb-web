<!--
  The start page's sync slab: without a code, the way to type it; with one, whether everything is synced, on which
  devices, and the way to them. The devices window also holds the switch for auto sync on this device and "Forget this
  device"; with auto sync off, "Sync now" stands here.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Session } from '../../session.svelte.ts';
  import SyncCodeWindow from './SyncCodeWindow.svelte';
  import SyncDevicesWindow from './SyncDevicesWindow.svelte';
  import SyncNowWindow from './SyncNowWindow.svelte';
  import type { SyncChoice } from '../../sync/sync.svelte.ts';

  interface Props {
    session: Session;
    t: Texts;
  }

  let { session, t }: Props = $props();
  const sync = $derived(session.sync);

  let typing = $state(false);
  let listing = $state(false);
  /** The "Sync now" window: for a sync now, or before auto sync goes back on (`again`). */
  let asking: 'now' | 'again' | null = $state(null);

  /** Characters changed here and not sent yet. */
  const waiting = $derived(session.characters.filter((c) => sync.mark(c) === 'waiting').length);

  const title = $derived(
    {
      off: t.syncOffTitle,
      synced: t.syncOnTitle,
      waiting: t.syncWaitingTitle,
      syncing: t.syncBusyTitle,
      offline: t.syncOfflineTitle,
      manual: t.syncManualTitle,
    }[sync.state],
  );

  /** "On Surface, iPad and this device. Last change 19:42." */
  const line = $derived.by(() => {
    if (!sync.auto) {
      // "1 character changed here. Last sync 19:42.": what Sync now would deal with, and since when.
      const count =
        waiting === 0
          ? t.syncChangedNone
          : waiting === 1
            ? t.syncChangedOne
            : fill(t.syncChangedMany, { count: waiting });
      return sync.lastSync ? `${count} ${fill(t.syncLastSync, { time: when(sync.lastSync) })}` : count;
    }
    if (sync.state === 'offline') return t.syncOfflineLine;
    const names = sync.devices.map((device) => (device.current ? t.syncThisDevice : device.name));
    const parts = names.length
      ? [fill(t.syncDevicesLine, { devices: new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(names) })]
      : [];
    const last = Math.max(0, ...Object.values(sync.server).map((c) => c.updated));
    if (last) parts.push(fill(t.syncLastChange, { time: when(last) }));
    return parts.join(' ');
  });

  /** With changes here, the window asks what happens to each first; without, it just syncs. */
  function syncNow() {
    if (waiting) asking = 'now';
    else void sync.syncNow();
  }

  /** Back on: changes made meanwhile would go out at once, so the window asks about them first. */
  function toggle() {
    if (sync.auto) sync.setAuto(false);
    else if (waiting) asking = 'again';
    else sync.setAuto(true);
  }

  async function confirmed(choices: Record<string, SyncChoice>) {
    const again = asking === 'again';
    asking = null;
    await sync.syncNow(choices);
    if (again) sync.setAuto(true);
  }

  /** Today a time ("19:42"), before that a date and time. */
  function when(at: number): string {
    const date = new Date(at);
    const today = date.toDateString() === new Date().toDateString();
    return today
      ? date.toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' })
      : date.toLocaleString(t.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
</script>

<section class="sync" data-state={sync.state} aria-labelledby="sync-title">
  <div>
    <h2 id="sync-title">{title}</h2>
    <p aria-live="polite">{sync.on ? line : sync.available ? t.syncOffLine : t.syncNoService}</p>
  </div>
  <!-- A build without a sync service has nothing to connect to, so no code to type and no buttons. -->
  {#if sync.available || sync.on}
    <div class="buttons">
      {#if sync.on}
        {#if !sync.auto}
          <button type="button" disabled={sync.state === 'syncing'} onclick={syncNow}>{t.syncNow}</button>
        {/if}
        <button type="button" onclick={() => (listing = true)}>{t.syncDevices}</button>
      {:else}
        <button type="button" onclick={() => (typing = true)}>{t.syncConnect}</button>
      {/if}
    </div>
  {/if}
</section>

{#if typing}
  <SyncCodeWindow {session} onclose={() => (typing = false)} {t} />
{/if}
{#if listing && sync.on}
  <SyncDevicesWindow {session} ontoggle={toggle} onclose={() => (listing = false)} {t} />
{/if}
<!-- After the devices window, which it opens over when the switch there goes back on. -->
{#if asking}
  <SyncNowWindow {session} again={asking === 'again'} onconfirm={confirmed} onclose={() => (asking = null)} {t} />
{/if}

<style>
  .sync {
    --lean: 16px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1rem;
    padding: 0.875rem calc(var(--lean) + 0.875rem);
    background: var(--slab, var(--surface));
    clip-path: polygon(var(--lean) 0, 100% 0, calc(100% - var(--lean)) 100%, 0 100%);
  }

  .sync > div:first-child {
    flex: 1 1 11rem;
    min-width: 0;
  }

  /* The title says the state in words; its colour only repeats it. */
  h2 {
    margin: 0;
    font-family: var(--font-display, var(--font));
    font-size: 1.3rem;
    font-variation-settings: 'CASL' 1;
    font-weight: 900;
    line-height: 1.1;
  }

  [data-state='synced'] h2 {
    color: var(--ok);
  }

  [data-state='offline'] h2 {
    color: var(--gp);
  }

  p {
    margin: 0.25rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  /* A band from edge to edge on phones, out of the page's side padding (CharacterList's .page). */
  @media (max-width: 699px) {
    .sync {
      margin-inline: calc(-1 * clamp(1rem, 4vw, 2rem));
      padding-inline: clamp(1rem, 4vw, 2rem);
      clip-path: none;
    }
  }
</style>
