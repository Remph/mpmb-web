<!--
  The fight's loot pile (mock round 1, layout A's right column): what the fallen monsters dropped and what was found
  afterwards, each "To the Lager" (the group's Lager, with its own ops: no change to the sync service in M19), and
  "All to the Lager" in the head. A row sent says "In the Lager". Handing out to one player comes with M20.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { withSent, type Fight, type Loot } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { lootOps } from '../../dm/loot.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';

  interface Props {
    fight: Fight;
    lager: LagerStore | null;
    d: DmTexts;
  }

  let { fight, lager, d }: Props = $props();
  /** What went wrong last: no group for a row, or no answer from the service. */
  let problem: string | null = $state(null);
  let sending = $state(false);

  // The Lager's groups are needed to know where a row goes: read them while the pile is on screen.
  $effect(() => lager?.watch());

  const open = $derived(fight.loot.filter((row) => !row.sent));
  const ready = $derived(Boolean(lager?.on && lager.lager));

  const kindText = (row: Loot) => d[`kind_${row.kind}`];
  const sourceText = (row: Loot) => (row.source ? fill(d.lootFrom, { name: row.source }) : d.lootFound);

  /** Sends rows one after the other; the fight marks each one that got through. */
  async function send(rows: readonly Loot[]) {
    if (!lager || sending) return;
    sending = true;
    problem = null;
    const sent = await rows.reduce<Promise<string[]>>(async (before, row) => {
      const done = await before;
      const current = lager.lager;
      const plan = current && lootOps(row, current, fight.name, () => crypto.randomUUID());
      if (!plan) {
        problem = d.lagerNoGroup;
        return done;
      }
      const ok = await lager.change(plan.ops);
      if (!ok) problem = d.lagerFailed;
      return ok ? [...done, row.id] : done;
    }, Promise.resolve([]));
    sending = false;
    // The fight as it is now: a turn may have passed while the rows were on their way.
    const now = encounters.fight;
    if (now && sent.length) await encounters.setFight(sent.reduce((f, id) => withSent(f, id), now));
  }
</script>

<section class="panel" aria-labelledby="loot-title">
  <div class="head">
    <h2 id="loot-title">{d.lootPile}</h2>
    {#if open.length > 1}
      <button type="button" class="link" disabled={!ready || sending} onclick={() => send(open)}>{d.allToLager}</button>
    {/if}
  </div>
  {#if fight.loot.length}
    <ul>
      {#each fight.loot as row (row.id)}
        <li>
          <div class="what">
            <b
              >{row.kind === 'coins'
                ? `${row.count} ${d.gold}`
                : row.name}{#if row.kind !== 'coins' && row.count > 1}{' '}× {row.count}{/if}</b
            >
            <span>{kindText(row)} · {sourceText(row)}</span>
          </div>
          {#if row.sent}
            <span class="sent">{d.inLager}</span>
          {:else}
            <button type="button" disabled={!ready || sending} onclick={() => send([row])}>{d.toLager}</button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint">{d.lootNone}</p>
  {/if}
  {#if lager && !lager.on}
    <!-- A build without a sync service offers no code on the start page, so don't send the DM looking for one. -->
    <p class="hint">{lager.available ? d.lagerOff : d.lagerNoService}</p>
  {/if}
  {#if problem}
    <p class="problem" role="alert">{problem}</p>
  {/if}
</section>

<style>
  .panel {
    min-width: 0;
    margin: 0;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 0.5rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  .link {
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-weight: 700;
  }

  ul {
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.5rem;
    padding: 0.375rem 0;
    border-top: 1px solid var(--line);
  }

  .what {
    display: grid;
    flex: 1 1 9rem;
    min-width: 0;
  }

  .what b {
    overflow-wrap: anywhere;
  }

  .what span {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  li button {
    flex: none;
    color: var(--accent);
    font-weight: 700;
  }

  .sent {
    flex: none;
    color: var(--ok);
    font-weight: 700;
  }

  .hint {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .problem {
    margin: 0.5rem 0 0;
    color: var(--danger);
    font-size: 0.875rem;
  }
</style>
