<!--
  An invite link opened on this device ("#/join/<token>"): the player names the device and joins; the service makes
  their sync code then and there and answers with it once, so only the player ever sees it. The code is shown here
  for the player's other devices, which connect with it as before. A link that lost its token on the way gets this
  window too, saying so: without it, the player would only see the start page and take the invite for broken.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Session } from '../../session.svelte.ts';
  import { guessDeviceName } from '../../sync/account.ts';
  import type { InvitePreview } from '../../sync/api.ts';
  import { campaignLine } from './campaign-line.ts';

  interface Props {
    session: Session;
    /** The invite token from the link; '' when the link came without one. */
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
  /** What the link is for, once the service said; null until then or when it didn't answer. */
  let preview = $state<InvitePreview | null>(null);
  const only = $derived(preview?.campaigns.length === 1 ? preview.campaigns[0] : undefined);
  const title = $derived(only ? fill(t.joinCampaign, { campaign: only.name }) : t.joinTitle);
  const runsOut = $derived(
    preview
      ? fill(t.joinRunsOut, {
          date: new Date(preview.expires).toLocaleDateString(t.locale, { day: 'numeric', month: 'long' }),
        })
      : t.joinOnce,
  );
  /** Signed in already when the window opened (as someone, maybe someone else): joining would mix two players. */
  const signedIn = untrack(() => session.sync.account);

  // Asked once for each link: a used or run-out one says so before the player types anything; no answer leaves the
  // plain window, and Join tries anyway. A new link pasted into the same tab comes in here, without a new window.
  $effect(() => {
    const asked = invite;
    preview = null;
    problem = '';
    if (signedIn || !asked) return;
    void untrack(() => session.sync.preview(asked)).then((answer) => {
      if (asked !== invite) return;
      if (typeof answer === 'object') preview = answer;
      else if (answer === 'used') problem = t.joinUsed;
    });
  });

  /**
   * Not while joining: the link is used up with the request, and the answer is the only time the code is shown. The
   * request ends by itself when no answer comes, so the window never stays shut in for long.
   */
  const close = () => {
    if (!busy) onclose();
  };

  async function join(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    problem = '';
    const asked = invite;
    const result = await session
      .joinSync(asked, name.trim() || guessDeviceName('', 0))
      .catch(() => 'offline' as const)
      .finally(() => (busy = false));
    if (typeof result === 'object') joined = { code: result.code, player: result.player };
    // Another link came in meanwhile: this refusal isn't about the one the window shows now.
    else if (asked !== invite) return;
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
{:else if !invite && !busy}
  <!-- Ahead of "already syncs": that one says to forget this device, which wouldn't make a link without its token work.
       Not while another link is still joining: the window can't be closed then, so the form stays until the answer. -->
  <Modal title={t.joinTitle} onescape={onclose} closeLabel={t.close}>
    <p class="lead" role="alert">{t.joinBroken}</p>
    {#snippet actions()}
      <button type="button" class="primary" onclick={onclose}>{t.close}</button>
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
  <Modal
    {title}
    eyebrow={preview ? fill(t.joinEyebrow, { player: preview.player }) : undefined}
    onescape={close}
    closeLabel={t.close}
  >
    <form id="sync-join" onsubmit={join}>
      {#if only}
        <p class="meta">{campaignLine(only, t)}</p>
      {:else if preview?.campaigns.length}
        <ul class="campaigns">
          {#each preview.campaigns as campaign (campaign.id)}
            <li><b>{campaign.name}</b><small>{campaignLine(campaign, t)}</small></li>
          {/each}
        </ul>
      {/if}
      <p class="lead">{t.joinLead}</p>
      <label>
        <span>{t.syncNameLabel}</span>
        <input bind:value={name} maxlength="80" autocomplete="off" />
      </label>
      <p class="hint">{runsOut}</p>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    </form>
    {#snippet actions()}
      <button type="button" class="quiet" disabled={busy} onclick={close}>{t.syncNotNow}</button>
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

  .meta {
    margin: -0.25rem 0 0.75rem;
    font-weight: 600;
  }

  /* Campaign, game master and group names are typed on the admin page: a long one-word name must wrap, not widen
     the window on a phone. */
  .meta,
  .campaigns li {
    overflow-wrap: anywhere;
    hyphens: auto;
  }

  .campaigns {
    display: grid;
    gap: 0.5rem;
    margin: 0 0 1rem;
    padding: 0;
    list-style: none;
  }

  .campaigns li {
    display: grid;
    gap: 0.125rem;
  }

  .campaigns small {
    color: var(--ink-muted);
    font-size: 0.875rem;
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
