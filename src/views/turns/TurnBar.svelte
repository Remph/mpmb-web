<!--
  "Your turn" / "You're next" on a player's device, over whatever is on screen, while the game master's fight names
  them. It reads only whose turn it is; it never interrupts with a window, and can be hidden until the turn moves on.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import type { Session } from '../../session.svelte.ts';
  import type { TurnNews } from '../../turns/protocol.ts';

  interface Props {
    session: Session;
    t: Texts;
  }

  let { session, t }: Props = $props();
  const turns = $derived(session.turns);
  const player = $derived(turns.player());

  $effect(() => {
    if (player === null) return;
    const store = turns;
    return untrack(() => store.watch());
  });

  /** The news of the open character's campaign first: a player at two tables sees the one they are playing. */
  const news: TurnNews | undefined = $derived.by(() => {
    // Signed out on this device: nothing reads the news any more, so the last one would stay on screen.
    if (player === null) return undefined;
    const campaign = session.current?.meta.campaign;
    return turns.news.find((entry) => entry.campaign === campaign) ?? turns.news[0];
  });
  const keyOf = (entry: TurnNews) => [entry.campaign, entry.round, entry.state, entry.name, entry.after].join('\n');
  let hidden = $state('');
  const shown = $derived(news && keyOf(news) !== hidden ? news : undefined);
</script>

<!-- screen-only: the bar is fixed, so a print would repeat it on every page. -->
<div class="screen-only" role="status">
  {#if shown}
    <div class="turn" class:now={shown.state === 'now'}>
      <p>
        <b>{shown.state === 'now' ? t.turnNow : t.turnNext}</b>
        <span>
          {shown.state === 'now'
            ? fill(t.turnNowLine, { name: shown.name, round: shown.round })
            : fill(t.turnNextLine, { after: shown.after, round: shown.round })}
        </span>
      </p>
      <button type="button" aria-label={t.turnHide} title={t.turnHide} onclick={() => (hidden = keyOf(shown))}>
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  {/if}
</div>

<style>
  /* Under the top bar and over the page, in the middle; on a phone at the top too, since the dice sit above the
     tab bar there. Windows (the browser's top layer) cover it. */
  .turn {
    position: fixed;
    z-index: 30;
    top: calc(3.75rem + env(safe-area-inset-top));
    left: 50%;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    width: max-content;
    max-width: calc(100% - 1.5rem);
    padding: 0 0.25rem 0 1.25rem;
    transform: translateX(-50%);
    border: 2px solid var(--accent);
    border-radius: 0.875rem;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 0.5rem 1.5rem rgb(0 0 0 / 25%);
  }

  @media (min-width: 700px) {
    .turn {
      top: calc(4.5rem + env(safe-area-inset-top));
    }
  }

  .turn.now {
    background: var(--accent);
    color: var(--on-accent);
  }

  p {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.75rem;
    min-width: 0;
    margin: 0;
    padding: 0.625rem 0;
  }

  b {
    font-size: 1.25rem;
  }

  span {
    overflow-wrap: anywhere;
  }

  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: 1rem;
  }
</style>
