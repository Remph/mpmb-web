<!--
  "Which campaign is this?": asked once for a campaign here that takes no characters from Sync, when its game master is
  in several there. The loot, the hand-outs and "Your turn" of its fights then go to the one picked. Opened by the first
  loot on its way to a Lager, or by "Change" under the pile.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Campaign } from '../../sync/api.ts';
  import RadioList from '../RadioList.svelte';
  import { campaignLine } from '../sync/campaign-line.ts';

  interface Props {
    campaigns: readonly Campaign[];
    /** The one it is now, or null when nobody said. */
    now: number | null;
    /** What the button does with the pick: "To the Lager", or "Save". */
    action: string;
    onpick: (campaign: number) => void;
    onclose: () => void;
    d: DmTexts;
    t: Texts;
  }

  let { campaigns, now, action, onpick, onclose, d, t }: Props = $props();

  let picked = $state<number | null>(null);
  const value = $derived(picked ?? now ?? undefined);
  // Those the game master leads come first: it is one of them, except for a game master Sync doesn't know as one.
  const options = $derived(
    [...campaigns]
      .sort((a, b) => Number(b.leads) - Number(a.leads))
      .map((campaign) => ({ value: campaign.id, title: campaign.name, line: campaignLine(campaign, t) })),
  );
</script>

<Modal title={d.whichCampaign} eyebrow={d.lootPile} onescape={onclose} closeLabel={d.close}>
  <div class="part">
    <RadioList legend={d.handOutCampaign} name="loot-campaign" {options} {value} onpick={(id) => (picked = id)} />
  </div>
  <p class="hint">{d.whichCampaignHint}</p>

  {#snippet actions()}
    <button type="button" class="quiet" onclick={onclose}>{d.cancel}</button>
    <button
      type="button"
      class="primary"
      disabled={value === undefined}
      onclick={() => value !== undefined && onpick(value)}
    >
      {action}
    </button>
  {/snippet}
</Modal>

<style>
  .part {
    margin: 0 0 0.75rem;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }
</style>
