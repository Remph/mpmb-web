<!--
  The player's devices: where their code is used and when each was last seen. Another device can be forgotten from here
  (a lost phone): it stops syncing at once. Below the list, what belongs to this device alone: the switch for auto sync,
  and "Forget this device", which also takes the characters out of this browser.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Session } from '../../session.svelte.ts';
  import OnOffSwitch from '../OnOffSwitch.svelte';

  interface Props {
    session: Session;
    /** The auto sync switch was tapped; the start page asks about changes made meanwhile before it goes back on. */
    ontoggle: () => void;
    onclose: () => void;
    t: Texts;
  }

  let { session, ontoggle, onclose, t }: Props = $props();
  const sync = $derived(session.sync);

  let loading = $state(true);
  let failed = $state(false);

  // Once, when the window opens: untracked, or every change to the account would read the list again.
  $effect(() => {
    untrack(() => void load());
  });

  async function load() {
    loading = true;
    failed = (await session.sync.listDevices()) === null;
    loading = false;
  }

  /** The other device asked about before it is forgotten: it would need the player's code again. */
  let asking: number | null = $state(null);

  async function forget(id: number) {
    asking = null;
    failed = !(await session.sync.forgetDevice(id));
  }

  /** The window steps aside: what came of it is said on the start page, and the list is no longer this device's. */
  function forgetThis() {
    onclose();
    void session.forgetThisDevice();
  }

  const when = (at: number) =>
    new Date(at).toLocaleString(t.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<Modal title={t.syncDevicesTitle} onescape={onclose} closeLabel={t.close}>
  <p class="lead">{t.syncDevicesLead}</p>
  {#if failed}<p class="problem" role="alert">{t.syncDevicesFailed}</p>{/if}
  {#if sync.devices.length}
    <ul aria-busy={loading}>
      {#each sync.devices as device (device.id)}
        <li>
          <span class="who">
            <b>{device.name}</b>
            <small>
              {#if device.current}<span class="tag">{t.syncThisDeviceTag}</span>{:else}{fill(t.syncSeen, {
                  when: when(device.lastSeen),
                })}{/if}
            </small>
          </span>
          {#if !device.current}
            <button
              type="button"
              class="quiet"
              aria-label={fill(t.syncForgetOneLabel, { device: device.name })}
              aria-expanded={asking === device.id}
              onclick={() => (asking = device.id)}
            >
              {t.syncForgetOne}
            </button>
          {/if}
          {#if asking === device.id}
            <div class="confirm" role="alertdialog" aria-labelledby="forget-ask">
              <p id="forget-ask">{fill(t.syncForgetOneAsk, { device: device.name })}</p>
              <div class="answers">
                <button type="button" class="danger" onclick={() => forget(device.id)}>{t.syncForgetOne}</button>
                <button type="button" onclick={() => (asking = null)}>{t.cancel}</button>
              </div>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <div class="auto">
    <span class="auto-text" id="sync-auto">
      <b>{t.syncAutoTitle}</b><small>{sync.auto ? t.syncAutoOnLine : t.syncAutoOffLine}</small>
    </span>
    <OnOffSwitch on={sync.auto} labelledby="sync-auto" onchange={ontoggle} {t} />
  </div>
  {#snippet actions()}
    <button type="button" class="quiet danger" onclick={forgetThis}>{t.syncForget}</button>
    <button type="button" class="primary" onclick={onclose}>{t.done}</button>
  {/snippet}
</Modal>

<style>
  .lead {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
  }

  .problem {
    color: var(--danger);
    font-weight: 600;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    min-height: 56px;
    border-top: 1px solid var(--line);
  }

  .who {
    display: grid;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .confirm {
    display: flex;
    flex: 1 1 100%;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    padding: 0.5rem 0.625rem;
    border: 1px solid var(--danger);
    border-radius: 0.5rem;
  }

  .confirm p {
    flex: 1 1 14rem;
    margin: 0;
    font-weight: 600;
  }

  /* One box, so that both answers go under the text together where there is no room beside it. */
  .answers {
    display: flex;
    gap: 0.5rem;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .auto {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 0.25rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }

  .auto-text {
    display: grid;
    min-width: 0;
  }

  .tag {
    color: var(--ok);
    font-weight: 700;
  }
</style>
