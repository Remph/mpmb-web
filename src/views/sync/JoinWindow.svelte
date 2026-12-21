<!--
  An invite link opened on this device ("#/join/<token>"): the player names the device and joins; the service makes
  their sync code then and there and answers with it once, so only the player ever sees it. The code is shown here
  for the player's other devices, which connect with it as before.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Session } from '../../session.svelte.ts';
  import { guessDeviceName } from '../../sync/account.ts';

  interface Props {
    session: Session;
    /** The invite token from the link. */
    invite: string;
    onclose: () => void;
    t: Texts;
  }

  let { session, invite, onclose, t }: Props = $props();

  // A first guess the player can change; read once, so switching the language doesn't overwrite what they typed.
  let name = $state(
    guessDeviceName(
      navigator.userAgent,
      navigator.maxTouchPoints,
      untrack(() => t.syncDeviceOn),
    ),
  );
  let busy = $state(false);
  let problem = $state('');
  /** After joining: the code and the player's name. */
  let joined = $state<{ code: string; player: string } | null>(null);
  let copied = $state(false);
  /** Signed in already when the window opened (as someone, maybe someone else): joining would mix two players. */
  const signedIn = untrack(() => session.sync.account);

  async function join(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    problem = '';
    const result = await session.joinSync(invite, name.trim() || guessDeviceName('', 0));
    busy = false;
    if (typeof result === 'object') joined = { code: result.code, player: result.player };
    else if (result === 'signedIn') problem = fill(t.joinSignedIn, { player: session.sync.account?.player ?? '' });
    else problem = { used: t.joinUsed, wait: t.syncWait, offline: t.syncNoAnswer }[result];
  }

  async function copy() {
    if (!joined) return;
    try {
      await navigator.clipboard.writeText(joined.code);
      copied = true;
    } catch {
      // No clipboard (an old browser, a blocked permission): the code stays on screen to copy by hand.
    }
  }
</script>

{#if joined}
  <Modal
    title={t.joinedTitle}
    eyebrow={fill(t.joinedEyebrow, { player: joined.player })}
    onescape={onclose}
    closeLabel={t.close}
  >
    <p class="code">{joined.code}</p>
    <p class="lead">{t.joinedLead}</p>
    {#snippet actions()}
      <button type="button" onclick={() => void copy()}>{copied ? t.joinedCopied : t.joinedCopy}</button>
      <button type="button" class="primary" onclick={onclose}>{t.done}</button>
    {/snippet}
  </Modal>
{:else if signedIn}
  <Modal title={t.joinTitle} onescape={onclose} closeLabel={t.close}>
    <p class="lead" role="alert">{fill(t.joinSignedIn, { player: signedIn.player })}</p>
    {#snippet actions()}
      <button type="button" class="primary" onclick={onclose}>{t.close}</button>
    {/snippet}
  </Modal>
{:else}
  <Modal title={t.joinTitle} onescape={onclose} closeLabel={t.close}>
    <form id="sync-join" onsubmit={join}>
      <p class="lead">{t.joinLead}</p>
      <label>
        <span>{t.syncNameLabel}</span>
        <input bind:value={name} maxlength="80" autocomplete="off" />
      </label>
      <p class="hint">{t.joinOnce}</p>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    </form>
    {#snippet actions()}
      <button type="button" class="quiet" onclick={onclose}>{t.syncNotNow}</button>
      <button type="submit" form="sync-join" class="primary" disabled={busy}>
        {busy ? t.joinBusy : t.joinButton}
      </button>
    {/snippet}
  </Modal>
{/if}

<style>
  .lead {
    margin: 0 0 1rem;
    color: var(--ink-muted);
  }

  label {
    display: grid;
    gap: 0.375rem;
    margin-bottom: 0.75rem;
  }

  label span {
    font-weight: 600;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    min-height: 48px;
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    /* At least 1rem everywhere: phones zoom in on smaller text boxes and stay zoomed. */
    font: inherit;
    font-size: 1rem;
  }

  .hint {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .code {
    margin: 0 0 1rem;
    padding: 0.75rem 1rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--ink);
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    overflow-wrap: anywhere;
    user-select: all;
  }

  .problem {
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }
</style>
