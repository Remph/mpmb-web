<!--
  The open character's campaign: which campaign's Lager its Inventory shows, and later where hand-outs can land.
  The campaigns come from the sync service (the admin keeps them); "None" means no Lager at all.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import type { Back } from '../../popups/back.ts';
  import Modal from '../../popups/Modal.svelte';
  import { readOnly, type Session } from '../../session.svelte.ts';
  import RadioList from '../RadioList.svelte';
  import { campaignLine } from './campaign-line.ts';

  interface Props {
    session: Session;
    onclose: () => void;
    /** The menu it was opened from, to go back to. */
    back?: Back;
    t: Texts;
  }

  let { session, onclose, back, t }: Props = $props();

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

<Modal title={fill(t.campaignTitle, { name })} onescape={onclose} closeLabel={t.close} {back}>
  {#if campaigns.list?.length}
    <div class="names">
      <RadioList
        legend={t.campaignPlaysIn}
        name="campaign"
        options={[
          ...campaigns.list.map((campaign) => ({
            value: campaign.id,
            title: campaign.name,
            line: campaignLine(campaign, t),
          })),
          { value: 'none' as const, title: t.campaignNone, line: t.campaignNoneLine },
        ]}
        value={shown}
        disabled={locked}
        onpick={(id) => (picked = id)}
      />
    </div>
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
  /* Campaign names are typed on the admin page: a long one-word German name ran past the window at 320 px. */
  .names {
    overflow-wrap: anywhere;
    hyphens: auto;
  }

  .hint {
    margin: 0.75rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
