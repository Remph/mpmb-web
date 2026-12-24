<!--
  Coins, magic items and gear on paper. A coin the character has none of gets a line to write on, the attuned items come
  first, and the gear ends with empty lines for what is found during play.
-->
<script lang="ts">
  import { localMeasures } from '../../decimals.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { GearItem, Inventory } from '../../play/read.ts';
  import { itemPiece } from '../../play/print.ts';
  import PrintText from './PrintText.svelte';

  interface Props {
    inventory: Inventory;
    /** MPMB's "Other holdings", a text of the player's. */
    holdings: string;
    /** The character's name. */
    name: string;
    t: Texts;
  }

  let { inventory, holdings, name, t }: Props = $props();

  const COINS = $derived({ pp: t.coinPp, gp: t.coinGp, ep: t.coinEp, sp: t.coinSp, cp: t.coinCp });
  /** The sheet keeps a purse without electrum as "0" or as nothing: both are a coin the character has none of. */
  const has = (amount: string): boolean => amount.trim() !== '' && amount.trim() !== '0';

  const magic = $derived(inventory.magicItems.toSorted((a, b) => Number(b.attuned) - Number(a.attuned)));
  const attuned = $derived(magic.filter((item) => item.attuned).length);

  const note = (item: GearItem): string =>
    [item.weight && fill(t.weightEach, { weight: localMeasures(item.weight, t.locale) }), item.location]
      .filter(Boolean)
      .join(', ');

  const GEAR_COLUMNS = 3;
  const LEAST_LINES = 3;
  /** At least three lines, and as many more as fill the last row. */
  const emptyLines = $derived(LEAST_LINES + ((GEAR_COLUMNS - (inventory.gear.length % GEAR_COLUMNS)) % GEAR_COLUMNS));
</script>

<section class="part inventory">
  <div class="keep">
    <h2 class="part-title">{t.tabInventory} <small>{name}</small></h2>
    <dl class="strip coins">
      {#each inventory.coins as coin (coin.key)}
        <div class={coin.key}>
          <dt>{COINS[coin.key]}</dt>
          <dd class={{ none: !has(coin.amount) }}>{has(coin.amount) ? coin.amount : ''}</dd>
        </div>
      {/each}
      {#if inventory.carried}<div class="carried">
          <dt>
            {inventory.capacity
              ? fill(t.printCapacity, { capacity: localMeasures(inventory.capacity, t.locale) })
              : t.printCarried}
          </dt>
          <dd>{localMeasures(inventory.carried, t.locale)}</dd>
        </div>{/if}
    </dl>
  </div>

  {#if magic.length}
    <h2 style:--room="{itemPiece(magic[0]?.description ?? '')}mm">
      {t.magicItems}
      {#if attuned}<small>{fill(t.printAttuned, { count: attuned })}</small>{/if}
    </h2>
    <div class="flow magic">
      {#each magic as item (item.row)}
        <div class="keep">
          <b class="name">{item.name}</b>
          {#if item.attuned}<span class="usage">{t.attuned}</span>{/if}
          {#if item.description}<p><PrintText text={item.description} /></p>{/if}
        </div>
      {/each}
    </div>
  {/if}

  <!-- In one piece: its empty lines alone on the next page would belong to nothing. -->
  <div class="keep">
    <h2>{t.gear}</h2>
    <ul class="gear">
      {#each inventory.gear as item (`${item.list}${item.row}`)}
        <li>
          <span>
            {item.name}{#if note(item)}{' '}<small>{note(item)}</small>{/if}
          </span>
          <i class="lead"></i>
          <b>{item.amount ?? ''}</b>
        </li>
      {/each}
      {#each { length: emptyLines } as _, i (i)}<li class="empty"></li>{/each}
    </ul>
  </div>

  {#if holdings}
    <h2>{t.otherHoldings}</h2>
    <p class="holdings">{holdings}</p>
  {/if}
</section>

<style>
  h2:not(.part-title) {
    margin-top: 4mm;
  }

  .coins dd {
    min-height: 8.4mm;
    font-size: 18pt;
  }

  .coins .none {
    width: 16mm;
    border-bottom: 0.75pt solid var(--p-line);
  }

  .coins .carried {
    flex: 1.7;
  }

  .pp {
    --k: var(--p-pp-coin);
  }

  .gp {
    --k: var(--p-gp);
  }

  .ep {
    --k: var(--p-ep);
  }

  .sp {
    --k: var(--p-sp);
  }

  .cp {
    --k: var(--p-cp);
  }

  .magic p {
    font-size: 8pt;
  }

  .gear {
    columns: 3;
    column-gap: 7mm;
  }

  .gear li {
    display: flex;
    gap: 1mm;
    align-items: baseline;
    padding: 0.75mm 0;
    break-inside: avoid;
  }

  .gear b {
    font-size: 9.5pt;
    font-weight: 800;
  }

  .gear .empty {
    height: 6.4mm;
    border-bottom: 0.6pt solid var(--p-line);
  }

  .holdings {
    white-space: pre-line;
  }
</style>
