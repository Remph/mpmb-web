<!--
  The round picture of a monster, an NPC or an item (pictures.ts): the game master's own, or an icon; a player has the
  first letter of the name. Never read out: the name always stands beside it. As large as --pic says.
-->
<script lang="ts">
  import { pathOf, type IconKey } from '../../dm/icons.ts';
  import { drawnAs, type Picture } from '../../dm/pictures.ts';

  interface Props {
    picture?: Picture | null;
    /** The icon it has without a picture. */
    icon?: IconKey;
    /** A player's name, for its letter. */
    player?: string;
    /** Slain: pale, like its name struck through. */
    down?: boolean;
  }

  let { picture = null, icon = 'monstrosity', player, down = false }: Props = $props();
  const drawn = $derived(drawnAs(picture, icon));
  /** A whole character, also one that takes two places in a string. */
  const letter = $derived([...(player ?? '')][0]?.toUpperCase() ?? '');
</script>

{#if player !== undefined}
  <span class="pic letter" aria-hidden="true">{letter}</span>
{:else if 'src' in drawn}
  <img class={['pic', { down }]} src={drawn.src} alt="" />
{:else}
  <span class={['pic icon', { down }]} aria-hidden="true">
    <svg viewBox="0 0 512 512"><path d={pathOf(drawn.icon)} /></svg>
  </span>
{/if}

<style>
  .pic {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--pic, 2.25rem);
    height: var(--pic, 2.25rem);
    border-radius: 50%;
    object-fit: cover;
  }

  .icon {
    background: var(--paper);
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--ink-muted);
  }

  svg {
    width: 68%;
    height: 68%;
    fill: currentcolor;
  }

  .letter {
    background: var(--accent-soft);
    color: var(--accent);
    font-size: calc(var(--pic, 2.25rem) * 0.45);
    font-weight: 800;
    line-height: 1;
  }

  .down {
    opacity: 0.45;
    filter: grayscale(1);
  }
</style>
