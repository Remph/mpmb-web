<!--
  A modal window on the browser's <dialog>: it sits in the top layer, keeps focus inside, and Escape
  asks `onescape` instead of closing it, because every pop-up must answer the script waiting for it.
  The X in the top-right corner does the same as Escape.
-->
<script module lang="ts">
  /** Each open window's openers, nearest first, for a window opened from inside it (see `openers` below). */
  const openersOf = new WeakMap<HTMLDialogElement, Element[]>();

  /** The app's open windows, oldest first. */
  const shown: HTMLDialogElement[] = [];
  /** When a window last left the page. */
  let leftAt = -Infinity;
  /** The openers of that window, for one that takes over from it. */
  let leftOpeners: Element[] = [];
  /**
   * A window that opens this soon after another one left takes over from it (the Sheet menu's Look, a rest from the
   * phone's More, whose window the worker sends a moment later). Nobody opens two windows by hand that fast.
   */
  const TAKES_OVER_MS = 150;

  /** The window on top when the current press began. */
  let pressedIn: HTMLDialogElement | null = null;

  /** Where and when an arrow was last clicked to go back. */
  let wentBack = { x: 0, y: 0, at: -Infinity };
  /** The current press is the second of a double click on that arrow. */
  let secondOnArrow = false;
  /** A double click's second press comes this soon, and this close to the first. */
  const DOUBLE_CLICK_MS = 400;
  const DOUBLE_CLICK_PX = 22;

  /**
   * A window that closes while a finger is on it (as it lifts, on its X, or when the browser closes it on a tap) is
   * gone before the click of that tap arrives. The click then lands on whatever lay under the finger: on the Build
   * step's weapons a tap on the X went to the weapon button behind it, which opened the list again, so the window
   * seemed not to close. A click whose press began in a window that has closed since, and that lands outside it, is
   * dropped.
   *
   * A double click on the arrow back has its second press in the menu that is there by then, on whatever entry lies
   * under the arrow: from the sheet's colour it opened Level up. After one of MPMB's windows it can also meet the page
   * behind, before the menu is there. That click is dropped too, unless it meets another arrow, where two quick taps
   * mean two steps back.
   *
   * Listens once for the whole page, ahead of everything else (capture on window).
   */
  function watchStrayClicks(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener(
      'pointerdown',
      (event) => {
        pressedIn = shown.at(-1) ?? null;
        secondOnArrow =
          !(event.target instanceof Element && event.target.closest('dialog > .back')) &&
          event.timeStamp - wentBack.at < DOUBLE_CLICK_MS &&
          Math.hypot(event.clientX - wentBack.x, event.clientY - wentBack.y) < DOUBLE_CLICK_PX;
      },
      true,
    );
    window.addEventListener(
      'click',
      (event) => {
        const was = pressedIn;
        pressedIn = null;
        // A key's click (detail 0) has no press to go with it.
        if (event.detail === 0) return;
        const closedSince = was !== null && (!was.open || !was.isConnected);
        const inside = event.target instanceof Node && was?.contains(event.target);
        if (!secondOnArrow && (!closedSince || inside)) return;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );
  }
  watchStrayClicks();
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import type { Snippet } from 'svelte';
  import type { Back } from './back.ts';
  import { holdsKeyboardBack } from './first-focus.ts';
  import { insideUnshrunk } from '../press.ts';

  interface Props {
    title: string;
    /** A small line over the title: whose window it is ("MPMB asks"). Part of the window's name. */
    eyebrow?: string;
    /** What the window is, read aloud before a title that only names whose it is (the Sheet menu). */
    spoken?: string;
    /** The sheet colour glows from the window's corner, as in the top bar, and the title is larger. */
    glow?: boolean;
    /** A line under the title, at the top of the body. */
    sub?: string;
    /** Escape and the X: the pop-up's "cancel" answer. */
    onescape: () => void;
    /** The X button's name for screen readers ("Close" in the current language). */
    closeLabel: string;
    /** Wide windows for lists (the sheet menu), narrow ones for questions. */
    wide?: boolean;
    /**
     * Always at its full height: a window as high as its list moves its search box away under the finger with every
     * letter typed.
     */
    steady?: boolean;
    /** MPMB's own dialogs: as wide as the screen allows, up to 96 rem. */
    widest?: boolean;
    /** Phones: sits on top of the play view's tab bar instead of covering it (the More sheet). */
    aboveTabBar?: boolean;
    /** From 700 px: a panel down the right edge, full height (the Lager); a bottom sheet on phones. */
    side?: boolean;
    /**
     * Opens by itself, not on the player's tap: the focus goes to the window, not to its first button. Someone typing
     * at that moment would press that button with their next space or Enter.
     */
    unasked?: boolean;
    /**
     * A window about one magic item: a large title on a glow in the item's rarity, by its classes in app.css ("rarity
     * very-rare"). With 'plain' the glow has the app's accent. Its content paints with --tone.
     */
    loot?: string;
    /** The menu this window took the place of: an arrow before the title leads back there. The X still closes for good. */
    back?: Back;
    children: Snippet;
    actions?: Snippet;
  }

  let {
    title,
    eyebrow = '',
    spoken = '',
    glow = false,
    sub = '',
    onescape,
    closeLabel,
    wide = false,
    steady = false,
    widest = false,
    aboveTabBar = false,
    side = false,
    unasked = false,
    loot = '',
    back,
    children,
    actions,
  }: Props = $props();
  let dialog: HTMLDialogElement | undefined = $state();
  const titleId = `modal-${Math.random().toString(36).slice(2)}`;

  $effect(() => {
    const own = dialog;
    if (!own) return;
    shown.push(own);
    return () => {
      shown.splice(shown.indexOf(own), 1);
      leftAt = performance.now();
      leftOpeners = openers;
    };
  });

  /** Takes over from a window that just left: the page behind stays dimmed instead of flashing up in between. */
  let takesOver = $state(false);
  $effect(() => {
    if (!dialog || dialog.open) return;
    takesOver = performance.now() - leftAt < TAKES_OVER_MS;
    dialog.showModal();
    if (unasked || holdsKeyboardBack(document.activeElement, matchMedia('(pointer: coarse)').matches)) dialog.focus();
  });

  /**
   * Back to where the player was: the button that opened the window gets the focus again when it closes, also after
   * Escape. A caller that moves the focus itself (the stat tiles do, after a tick) still wins: this
   * only acts when the focus fell to the page.
   *
   * A window opened from inside another one that then steps aside (the Sheet menu's Look, Rollback or Print) would
   * lose its opener with the first window, so it also remembers that window's openers, nearest first, and goes back
   * to the first one still on the page (the ☰ button). Read when the component is created, before the window
   * underneath is gone.
   */
  const focused = typeof document === 'undefined' ? null : document.activeElement;
  /** The page itself has the focus when nothing does, and is nowhere to go back to. */
  const active = focused?.tagName === 'BODY' ? null : focused;
  const outer = active?.closest('dialog');
  // Two windows that stand in different places of the page (the Sheet menu and Print): the old one can be gone
  // before this one is created, and its openers with it.
  const gone = !active && performance.now() - leftAt < TAKES_OVER_MS;
  const openers: Element[] = [
    ...(active ? [active] : []),
    ...((outer && openersOf.get(outer)) ?? []),
    ...(gone ? leftOpeners : []),
  ];
  $effect(() => {
    if (dialog) openersOf.set(dialog, openers);
  });
  $effect(() => () => {
    queueMicrotask(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      const back = openers.find((el) => el instanceof HTMLElement && el.isConnected);
      if (lost && back instanceof HTMLElement) back.focus();
    });
  });

  /** Whether this window already passed a cancel on to `onescape` (Escape or the X). */
  let escaped = false;
  /** Shown again after the browser closed it: no second rise, which looked like the window jumping. */
  let again = $state(false);

  function escape() {
    escaped = true;
    onescape();
  }

  /**
   * The X answers a finger when it lifts, not only on the click after it. On an iPad that click got lost, the window
   * only moved a little, and it took several taps to close. A touch's pointer stays with the X it went down on, so the
   * lift reaches it even if the window moved under the finger in between. The click that follows goes nowhere once the
   * window is gone (`watchStrayClicks`); a window that stays after its answer (a pop-up whose script is busy) ignores
   * it, so it isn't answered twice.
   */
  let touchOnX: number | null = null;
  let liftedAt = -Infinity;
  /** How long after a lift the X's click counts as the same tap: iOS sends it up to about 350 ms later. */
  const SAME_TAP_MS = 800;

  function xDown(event: PointerEvent) {
    touchOnX = event.pointerType === 'mouse' ? null : event.pointerId;
  }

  function xUp(event: PointerEvent) {
    if (touchOnX === null || event.pointerId !== touchOnX) return;
    touchOnX = null;
    // A finger slid off the X before it lifted cancels, as a click would.
    const x = event.currentTarget as HTMLElement;
    const rect = x.getBoundingClientRect();
    const box = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: x.offsetWidth,
      height: x.offsetHeight,
    };
    if (!insideUnshrunk(box, event.clientX, event.clientY)) return;
    liftedAt = event.timeStamp;
    escape();
  }

  function xClick(event: MouseEvent) {
    if (event.timeStamp - liftedAt < SAME_TAP_MS) return;
    escape();
  }

  function goBack(event: MouseEvent) {
    // A key's click (detail 0) has no place.
    if (event.detail > 0) wentBack = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    back?.go();
  }

  function cancel(event: Event) {
    event.preventDefault();
    escape();
  }

  /**
   * The browser can close a modal <dialog> without asking first (no cancel event): a second Escape without a click in
   * between does in Firefox and Chromium. On an iPad, a tap on the X or outside the window only made it jump, and it
   * took several taps to close: Safari closing it that way fits, since the window opened again at once and the X's
   * click got lost with it. A close nobody asked for counts as Escape now, the window's cancel answer, which closes it.
   * Only a window that already had its cancel answer, or that stays after it (a pop-up whose script is still busy),
   * opens again, because the script waiting for it still needs an answer.
   */
  async function closed() {
    if (!dialog?.isConnected || dialog.open) return;
    if (!escaped) escape();
    // The answer takes the window off the page in the next update; wait for it before showing it again.
    await tick();
    if (dialog?.isConnected && !dialog.open) {
      again = true;
      dialog.showModal();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class={[
    loot && `loot ${loot}`,
    {
      wide,
      steady,
      widest,
      'above-bar': aboveTabBar,
      side,
      glow,
      again,
      'takes-over': takesOver,
      'has-back': back,
    },
  ]}
  aria-labelledby={titleId}
  oncancel={cancel}
  onclose={closed}
>
  <h2 id={titleId}>
    {#if spoken}<span class="sr-only">{spoken}: </span>{/if}{#if eyebrow}<span class="eyebrow">
        {eyebrow}
      </span>{/if}{title}
  </h2>
  <div class="body">
    {#if sub}<p class="sub">{sub}</p>{/if}
    {@render children()}
  </div>
  {#if actions}
    <div class="actions">
      {@render actions()}
    </div>
  {/if}
  <!--
    Last in the document so that opening the dialog still focuses the first field or menu entry, not
    the way back or the X; their styles put them in the top corners, where people look for them.
  -->
  {#if back}
    <button type="button" class="boxed back" aria-label={back.label} title={back.label} onclick={goBack}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
    </button>
  {/if}
  <button
    type="button"
    class="boxed close"
    aria-label={closeLabel}
    title={closeLabel}
    onpointerdown={xDown}
    onpointerup={xUp}
    onpointercancel={() => (touchOnX = null)}
    onclick={xClick}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
  </button>
</dialog>

<style>
  dialog {
    width: min(30rem, calc(100vw - 2rem));
    /* The small viewport (browser bars shown): a window opened while the bars were hidden still fits
       when they come back. Less while a touch keyboard is up: the part of the screen over it (keyboard.ts). */
    --room: min(100svh, var(--seen-height, 100svh));
    inset-block: var(--seen-top, 0px) calc(100% - var(--seen-top, 0px) - var(--seen-height, 100%));
    max-height: calc(var(--room) - 2rem);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 1rem 3rem rgb(0 0 0 / 0.3);
    /*
     * The title row and buttons stay put; the body scrolls when the content is long. Not a grid: Safari up to 26 takes
     * the screen's height for the row that may shrink, not the content's. A short window was as tall as the screen
     * there, and each time the visible part changed (a keyboard, the iPad turned) it took a new height, down to half of
     * its content, and moved away under the finger that tapped a button in it.
     */
    display: flex;
    flex-direction: column;
  }

  dialog > * {
    flex: none;
  }

  dialog:not([open]) {
    display: none;
  }

  dialog.wide {
    width: min(56rem, calc(100vw - 2rem));
  }

  dialog.steady {
    height: min(44rem, calc(var(--room) - 2rem));
  }

  /* The item's colour comes in from its drawing's corner and fades out into the window, as the sheet's in the top bar. */
  dialog.loot {
    --tone: var(--rarity, var(--accent));
    width: min(34rem, calc(100vw - 2rem));
    background: radial-gradient(120% 22rem at 85% 0, var(--rarity-soft, var(--accent-soft)), transparent) var(--surface);
  }

  dialog.loot > h2 {
    padding-top: 1.25rem;
    font-size: 1.75rem;
    line-height: 1.15;
  }

  /* A sheet's own colour can be close to a rarity's ground (green on green); on its own ground it is readable. */
  dialog.loot.rarity .eyebrow {
    color: var(--ink-muted);
  }

  /*
   * MPMB's dialogs are laid out for Acrobat's wide windows; take what the screen offers. Source
   * Selection with its list of excluded elements needs about 1400 px to keep its lists readable.
   * Dialogs whose elements keep MPMB's narrower widths (Spell and Class Selection) get only as wide
   * as their content, so they don't show an empty band on the right.
   */
  dialog.widest {
    width: fit-content;
    min-width: min(56rem, calc(100vw - 2rem));
    max-width: min(96rem, calc(100vw - 2rem));
  }

  /*
   * The Lager's panel: down the right edge over the right column, so the hit points
   * and the tabs on the left stay in view. Phones keep the bottom sheet below.
   */
  @media (min-width: 700px) {
    dialog.side {
      width: min(32rem, 100vw);
      height: var(--room);
      max-height: var(--room);
      margin: 0 0 0 auto;
      border-width: 0 0 0 1px;
      border-radius: 0;
    }
  }

  /*
   * The window itself holds the focus on a touch screen when its first field is a search box (see first-focus.ts).
   * Moved there from the search box, which always shows a ring, the browser rings the whole window too; the window
   * is a resting place for the focus, not a control, so it has no ring.
   */
  dialog:focus-visible {
    outline: none;
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.45);
  }

  h2 {
    /* Beside the X, and at least as high. */
    min-height: calc(var(--tap) + 0.375rem);
    margin: 0 calc(var(--tap) + 0.375rem) 0 0;
    padding: 1rem 0.25rem 0.5rem 1.25rem;
    font-family: var(--font-display, var(--font));
    font-size: 1.375rem;
    font-weight: 800;
    line-height: 1.2;
    /* A typed name can be one long word, wider than a phone's window. */
    overflow-wrap: anywhere;
  }

  .eyebrow {
    display: block;
    margin-bottom: 0.125rem;
    color: var(--accent);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Without a sheet colour (purple, or switched off) the window keeps its plain ground, like the top bar. */
  :global([data-sheet]) dialog.glow {
    background:
      radial-gradient(
        ellipse 38rem 26rem at 0 0,
        color-mix(in srgb, var(--sheet) var(--window-glow), transparent),
        transparent
      ),
      var(--surface);
  }

  .sub {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
  }

  .body {
    flex: 1 1 auto;
    min-height: 0;
    padding: 0.25rem 1.25rem 1rem;
    overflow: auto;
    overscroll-behavior: contain;
  }

  .actions {
    --button-ink: var(--ink);
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
    padding: 0.75rem 1.25rem 1rem;
    border-top: 1px solid var(--line);
  }

  .close,
  .back {
    position: absolute;
    top: 0.375rem;
    right: 0.375rem;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: var(--ink-muted);
    cursor: pointer;
  }

  .back {
    right: auto;
    left: 0.375rem;
  }

  /* Room for the arrow. */
  dialog.has-back > h2 {
    margin-left: calc(var(--tap) + 0.375rem);
    padding-left: 0.25rem;
  }

  .close:hover,
  .close:focus-visible,
  .back:hover,
  .back:focus-visible {
    background: var(--hover);
    color: var(--ink);
  }

  /*
   * The page behind stays where it is while a window is open. A phone scrolls it under the sheet otherwise. On an
   * iPad, taps and swipes in a long window (the Sheet menu) made the window change size instead of doing what they
   * should; a swipe there scrolls the page behind it, which also folds Safari's bars away and back. Touch
   * screens only above phone widths: a tablet's scroll bars float, so hiding them moves nothing, while a laptop's
   * page would shift sideways by its scroll bar's width. On screen only: the lock is about scrolling, and a page
   * printed while a window is open (Ctrl+P, the share sheet) keeps its own overflow.
   */
  @media screen and (max-width: 699px), screen and (pointer: coarse) {
    :global(html:has(dialog[open])) {
      overflow: hidden;
    }
  }

  /*
   * Phones: every window comes up from the bottom edge, full width, where the thumb
   * is, and the buttons share the bottom row. No drag handle: it would promise a swipe that isn't there.
   */
  @media (max-width: 699px) {
    dialog,
    dialog.wide,
    dialog.widest,
    dialog.loot {
      width: 100%;
      min-width: 0;
      max-width: 100%;
      max-height: calc(var(--room) - 2.5rem);
      margin: auto 0 0;
      border-width: 1px 0 0;
      border-radius: 1.125rem 1.125rem 0 0;
      box-shadow: 0 -0.5rem 2rem rgb(0 0 0 / 0.25);
    }

    dialog.steady {
      height: calc(var(--room) - 2.5rem);
    }

    h2 {
      padding: 0.875rem 0.25rem 0.5rem 1rem;
    }

    dialog.loot > h2 {
      padding-top: 1rem;
      font-size: 1.5rem;
    }

    .body {
      padding: 0.25rem 1rem 1rem;
    }

    .actions {
      padding: 0.75rem 1rem max(1rem, env(safe-area-inset-bottom));
    }

    /*
     * Up to three buttons share the row equally (6 rem each fits three in 360 px); a fourth starts a new row.
     * `min-width: auto` (app.css gives buttons 44 px) keeps a button as wide as its longest word: German
     * "herunterladen" ran out of a third of 360 px, now the row wraps instead.
     */
    .actions > :global(*) {
      flex: 1 1 6rem;
      min-width: auto;
    }

    /* Without a button row the body reaches the bottom edge: keep it above the home bar. */
    .body:last-of-type {
      padding-bottom: max(1rem, env(safe-area-inset-bottom));
    }

    /*
     * The More sheet sits on the tab bar, so the bar and its lit More stay in view under the
     * dimmed backdrop. The bar's height: CharacterView's .tabbar (its places plus the border and the home bar).
     */
    dialog.above-bar {
      --bar: calc(var(--tab-bar-height) + 1px + env(safe-area-inset-bottom));
      max-height: calc(var(--room) - 2.5rem - var(--bar));
      margin-bottom: var(--bar);
    }

    .above-bar .body:last-of-type {
      padding-bottom: 1rem;
    }
  }

  /*
   * Motion: a window rises and settles while the page behind dims in, so the eye sees where it came
   * from. The Lager's panel comes in from the right edge it sits on, a phone's sheet from the bottom. Only opening
   * moves: a window leaves the page at once when it closes. `translate` and `scale`, not `transform`, so nothing a
   * window sets itself gets replaced while it moves.
   */
  @media (prefers-reduced-motion: no-preference) {
    dialog[open] {
      animation: rise 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    dialog[open]::backdrop {
      animation: dim 200ms ease-out;
    }

    @media (min-width: 700px) {
      dialog.side[open] {
        animation: from-right 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
      }
    }

    @media (max-width: 699px) {
      dialog[open] {
        animation: from-bottom 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
      }

      /* The More sheet rises a little instead: from the bottom edge it would slide over the tab bar it sits on. */
      dialog.above-bar[open] {
        animation: rise 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
      }
    }
  }

  dialog.again[open],
  dialog.again[open]::backdrop,
  dialog.takes-over[open]::backdrop {
    animation: none;
  }

  @keyframes rise {
    from {
      opacity: 0;
      translate: 0 0.75rem;
      scale: 0.97;
    }
  }

  @keyframes dim {
    from {
      opacity: 0;
    }
  }

  @keyframes from-right {
    from {
      translate: 100% 0;
    }
  }

  @keyframes from-bottom {
    from {
      translate: 0 100%;
    }
  }

  .close svg,
  .back svg {
    width: 1.25rem;
    height: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.25;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
