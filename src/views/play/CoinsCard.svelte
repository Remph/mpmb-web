<!--
  The coins, each in its metal, with the lifestyle they pay for and their worth in gold.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { lifestyleText } from '../../play/labels.ts';
  import { goldTotal } from '../../play/read.ts';
  import type { Inventory } from '../../play/read.ts';
  import { appliesOnLeaving } from '../../typed.svelte.ts';

  interface Props {
    inventory: Inventory;
    disabled: boolean;
    change: (steps: Step[]) => void;
    t: Texts;
  }

  let { inventory, disabled, change, t }: Props = $props();

  const COIN_NAMES = {
    pp: ['coinPp', 'coinPpShort'],
    gp: ['coinGp', 'coinGpShort'],
    ep: ['coinEp', 'coinEpShort'],
    sp: ['coinSp', 'coinSpShort'],
    cp: ['coinCp', 'coinCpShort'],
  } as const;
  const total = $derived(goldTotal(inventory.coins));
  const number = $derived(new Intl.NumberFormat(t.locale, { maximumFractionDigits: 2 }));

  /** A coin field takes what the player types; MPMB's own scripts check it. */
  function setCoins(coin: Inventory['coins'][number], typed: string): boolean {
    const text = typed.trim();
    if (text === coin.amount) return false;
    change([{ edit: coin.field, text }]);
    return true;
  }
</script>

<section class="panel" aria-labelledby="coins-title">
  <h2 id="coins-title">{t.coins}</h2>
  <div class="coin-row">
    <div class="coins">
      {#each inventory.coins as coin (coin.key)}
        <label class="coin {coin.key}">
          <input
            type="text"
            inputmode="numeric"
            {disabled}
            {@attach appliesOnLeaving(
              () => coin.amount,
              (typed) => setCoins(coin, typed),
            )}
          />
          <span><b>{t[COIN_NAMES[coin.key][0]]}</b> {t[COIN_NAMES[coin.key][1]]}</span>
        </label>
      {/each}
    </div>
  </div>
  {#if inventory.lifestyle || total !== null}
    <div class="purse">
      <span>
        {#if inventory.lifestyle}{lifestyleText(inventory.lifestyle, inventory.lifestyleCost, t)}{/if}
      </span>
      {#if total !== null}<span>{fill(t.goldTotal, { total: number.format(total) })}</span>{/if}
    </div>
  {/if}
</section>

<style>
  .panel {
    margin-bottom: 0.625rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .coin-row {
    container-type: inline-size;
  }

  .coins {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 0.375rem;
  }

  /*
   * A box needs about 4.25rem for four digits and 44 px to tap. Five of those and their gaps take 22.75rem; in a
   * narrower card (a 320 px phone) the coins go in two rows of three and two.
   */
  @container (width < 22.75rem) {
    .coins {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  /* The coin's metal on its rim and name; the number keeps the ink colour so it reads in both themes. */
  .coin {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.25rem 0.25rem 0.375rem;
    border: 2px solid var(--coin);
    border-radius: 0.625rem;
    background: var(--coin-soft);
    color: var(--coin);
    font-size: 0.8125rem;
    text-align: center;
  }

  .coin span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /*
   * Phones: five coins in 312 px leave 56 px each, too narrow for "Platinum" or "Elektrum" (they broke
   * mid-word). The short name stays in sight; the long one stays in the field's label for screen readers.
   */
  @media (max-width: 699px) {
    .coin b {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .coin span {
      font-size: 0.875rem;
      font-weight: 700;
    }
  }

  .pp {
    --coin: var(--pp);
    --coin-soft: var(--pp-soft);
  }

  .gp {
    --coin: var(--gp);
    --coin-soft: var(--gp-soft);
  }

  .ep {
    --coin: var(--ep);
    --coin-soft: var(--ep-soft);
  }

  .sp {
    --coin: var(--sp);
    --coin-soft: var(--sp-soft);
  }

  .cp {
    --coin: var(--cp);
    --coin-soft: var(--cp-soft);
  }

  .coin input {
    width: 100%;
    min-height: var(--tap);
    border: 0;
    border-radius: 0.375rem;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1.25rem;
    font-weight: 800;
    text-align: center;
  }

  .coin input:focus-visible {
    outline: 2px solid var(--coin);
    background: var(--surface);
  }

  .purse {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    margin-top: 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
