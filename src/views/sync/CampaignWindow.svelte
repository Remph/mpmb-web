<!--
  The open character's campaign: which campaign's Lager its Inventory shows, and later where hand-outs can land.
  The campaigns come from the sync service (the admin keeps them); "None" means no Lager at all.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import { readOnly, type Session } from '../../session.svelte.ts';
  import { campaignLine } from './campaign-line.ts';

  interface Props {
    session: Session;
    onclose: () => void;
    t: Texts;
  }

  let { session, onclose, t }: Props = $props();

  const open = $derived(session.current);
  const campaigns = $derived(session.campaigns);
  const name = $derived(open?.meta.name || t.unnamed);
  /** The pick on screen; unset, the first campaign is what the Lager shows, so it starts there. */
  let picked = $state<number | 'none' | null>(null);
  const shown = $derived(picked ?? open?.meta.campaign ?? campaigns.list?.[0]?.id ?? null);
  const locked = $derived(!open || readOnly(open.status));

  // Read once when the window opens. Not in an $effect: refresh() reads the list it then replaces, so an effect asked
  // the service again after every answer, hundreds of times a second.
  void untrack(() => session.campaigns.refresh());

  function save() {
    if (shown !== null) void session.setCampaign(shown);
    onclose();
  }
</script>

<Modal title={fill(t.campaignTitle, { name })} onescape={onclose} closeLabel={t.close}>
  {#if campaigns.list?.length}
    <fieldset>
      <legend>{t.campaignPlaysIn}</legend>
      {#each campaigns.list as campaign (campaign.id)}
        <label class="row">
          <input
            type="radio"
            name="campaign"
            checked={shown === campaign.id}
            disabled={locked}
            onchange={() => (picked = campaign.id)}
          />
          <span><b>{campaign.name}</b><small>{campaignLine(campaign, t)}</small></span>
        </label>
      {/each}
      <label class="row">
        <input
          type="radio"
          name="campaign"
          checked={shown === 'none'}
          disabled={locked}
          onchange={() => (picked = 'none')}
        />
        <span><b>{t.campaignNone}</b><small>{t.campaignNoneLine}</small></span>
      </label>
    </fieldset>
    <p class="hint">{fill(t.campaignHint, { name })}</p>
  {:else if campaigns.status === 'loading'}
    <p class="hint" role="status">{t.campaignLoading}</p>
  {:else if campaigns.status === 'ready'}
    <p class="hint">{t.campaignEmpty}</p>
  {:else}
    <p class="hint" role="alert">{t.campaignOffline}</p>
  {/if}

  {#snippet actions()}
    {#if campaigns.list?.length}
      <button type="button" class="quiet" onclick={onclose}>{t.cancel}</button>
      <button type="button" class="primary" disabled={locked} onclick={save}>{t.campaignSave}</button>
    {:else}
      <button type="button" class="primary" onclick={onclose}>{t.close}</button>
    {/if}
  {/snippet}
</Modal>

<style>
  fieldset {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    cursor: pointer;
  }

  .row:has(input:checked) {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .row input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .row span {
    display: grid;
    /* Campaign names are typed on the admin page: a long one-word German name ran past the window at 320 px. */
    min-width: 0;
    overflow-wrap: anywhere;
    hyphens: auto;
  }

  .row small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hint {
    margin: 0.75rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
