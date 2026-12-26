<!--
  "Your turn" / "You're next" on a player's device, on every page, while the game master's fight names them, in a strip
  along the edge (EdgeStrip). It reads only whose turn it is, and can be hidden until the turn moves on.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import type { Session } from '../../session.svelte.ts';
  import type { TurnNews } from '../../turns/protocol.ts';
  import EdgeStrip from '../EdgeStrip.svelte';

  interface Props {
    session: Session;
    /** Whether the strip shows: other news waits for its place (NewVersionBar). */
    showing?: boolean;
    t: Texts;
  }

  let { session, showing = $bindable(false), t }: Props = $props();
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
  $effect.pre(() => {
    showing = shown !== undefined;
  });
</script>

<!-- screen-only: it sticks to the window, so a print would show it. -->
<div class="place screen-only" role="status">
  {#if shown}
    <EdgeStrip strong={shown.state === 'now'} hideLabel={t.turnHide} onhide={() => (hidden = keyOf(shown))}>
      <p>
        <b>{shown.state === 'now' ? t.turnNow : t.turnNext}</b>
        <span>
          {shown.state === 'now'
            ? fill(t.turnNowLine, { name: shown.name, round: shown.round })
            : fill(t.turnNextLine, { after: shown.after, round: shown.round })}
        </span>
      </p>
    </EdgeStrip>
  {/if}
</div>

<style>
  /* No box of its own: the strip then sticks for the whole length of the page, not only inside this one. */
  .place {
    display: contents;
  }

  p {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: 0 0.75rem;
    min-width: 0;
    margin: 0;
    padding: 0.375rem 0;
  }

  b {
    font-size: 1.125rem;
  }

  span {
    overflow-wrap: anywhere;
  }

  @media (max-width: 699px) {
    p {
      justify-content: flex-start;
    }
  }
</style>
