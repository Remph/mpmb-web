<!--
  "Your turn" / "You're next" on a player's device, on every page, while the game master's fight names them. A strip
  along the top of the page, on phones along the bottom above the places, in reach of the thumb. It reads only whose
  turn it is; it never interrupts with a window, covers nothing, and can be hidden until the turn moves on.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { slide } from 'svelte/transition';
  import { fill, type Texts } from '../../i18n.ts';
  import { motionMs } from '../../motion.ts';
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

  /** Motion: the strip slides in from its edge and out again, and the page glides along instead of dropping. */
  const SLIDE_MS = 280;

  /**
   * Its height on screen (a long name wraps to two lines), as room for what shares its edge (app.css). Followed on the
   * element itself, so the room grows and shrinks with the strip while it slides. The observer tells the first height
   * too, before anything is painted. Measured right here it was the full one, before the slide begins: what is as tall
   * as the window minus the strip shrank for that moment, and a page scrolled to its end jumped up by it.
   */
  function keepRoom(strip: HTMLElement): () => void {
    const root = document.documentElement.style;
    const watch = new ResizeObserver(() => root.setProperty('--turn-height', `${strip.offsetHeight}px`));
    watch.observe(strip, { box: 'border-box' });
    return () => {
      watch.disconnect();
      root.removeProperty('--turn-height');
    };
  }
</script>

<!-- screen-only: it sticks to the window, so a print would show it. -->
<div class="place screen-only" role="status">
  {#if shown}
    <div
      class="turn"
      class:now={shown.state === 'now'}
      {@attach keepRoom}
      transition:slide={{ duration: motionMs(SLIDE_MS) }}
    >
      <div class="line">
        <p>
          <b>{shown.state === 'now' ? t.turnNow : t.turnNext}</b>
          <span>
            {shown.state === 'now'
              ? fill(t.turnNowLine, { name: shown.name, round: shown.round })
              : fill(t.turnNextLine, { after: shown.after, round: shown.round })}
          </span>
        </p>
        <button
          type="button"
          class="boxed"
          aria-label={t.turnHide}
          title={t.turnHide}
          onclick={() => (hidden = keyOf(shown))}
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* No box of its own: the strip then sticks for the whole length of the page, not only inside this one. */
  .place {
    display: contents;
  }

  .turn {
    position: sticky;
    z-index: 30;
    top: 0;
    /* While it slides, its line keeps to the strip's moving edge, so it comes in with it. */
    display: flex;
    align-items: flex-end;
    padding: 0 max(0.25rem, env(safe-area-inset-right)) 0 max(1rem, env(safe-area-inset-left));
    border-bottom: 2px solid var(--accent);
    background: var(--surface);
    color: var(--ink);
  }

  .line {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
  }

  .turn.now {
    background: var(--accent);
    color: var(--on-accent);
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

  /* Phones: at the bottom, on the places where a character has them, else at the edge of the screen. */
  @media (max-width: 699px) {
    .turn {
      position: fixed;
      z-index: 6;
      align-items: flex-start;
      top: auto;
      right: 0;
      bottom: 0;
      left: 0;
      padding-bottom: env(safe-area-inset-bottom);
      border-top: 2px solid var(--accent);
      border-bottom: 0;
    }

    :global(body:has(.tabbar)) .turn {
      bottom: calc(var(--tab-bar-height) + 1px + env(safe-area-inset-bottom));
      padding-bottom: 0;
    }

    p {
      justify-content: flex-start;
    }
  }
</style>
