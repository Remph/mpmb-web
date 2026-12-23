<!--
  A portrait on a slab of its character's colour. A photo fills its part of the slab with the face kept in view, and
  the colour comes up over it from the side of the text. A figure without a background stands whole on the colour:
  never cropped, never tinted, its head a little over the slab's edge. The slab around it sets --fill and places the
  box; this fills it.
-->
<script lang="ts">
  import { DEFAULT_FACE, type Face, type PictureKind } from '../../play/pictures.ts';

  interface Props {
    src: string;
    face?: Face | undefined;
    kind: PictureKind;
  }

  let { src, face, kind }: Props = $props();
  const at = $derived(face ?? DEFAULT_FACE);
  let width = $state(0);
  let height = $state(0);
</script>

<span
  class="pic"
  class:cut={kind !== 'photo'}
  class:bust={kind === 'bust'}
  style:--ratio={width && height ? width / height : 1}
  style:--face-x={at.x}
  style:--face-y={at.y}
>
  <img {src} alt="" draggable="false" bind:naturalWidth={width} bind:naturalHeight={height} />
</span>

<style>
  .pic {
    position: absolute;
    inset: 0;
    overflow: hidden;
    container-type: size;
  }

  /*
   * As big as it takes to fill the box, then moved so the face comes to the middle and a third down, as far as the
   * picture's edges allow. object-position can't do that: it moves the picture by shares of what is cut off.
   */
  img {
    --w: max(100cqw, calc(100cqh * var(--ratio)));
    --h: calc(var(--w) / var(--ratio));
    position: absolute;
    top: clamp(calc(100cqh - var(--h)), calc(var(--face-at, 35cqh) - var(--face-y) * var(--h)), 0px);
    left: clamp(calc(100cqw - var(--w)), calc(50cqw - var(--face-x) * var(--w)), 0px);
    width: var(--w);
    max-width: none;
    height: var(--h);
  }

  .pic::after {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--scrim, none);
  }

  .cut {
    overflow: visible;
  }

  /* Whole, as big as the box allows: hung from its upper edge, or standing on its lower one (--stand: 0px). */
  .cut img {
    --w: min(100cqw, calc(100cqh * var(--ratio)));
    inset: var(--hang, 0px) 0px var(--stand, auto) auto;
  }

  .cut::after {
    content: none;
  }

  /* Where the picture's own lower edge cuts the figure off, it fades out, unless it stands on the slab's edge. */
  .bust img {
    mask-image: var(--bust-fade, linear-gradient(0deg, transparent, black 22%));
  }
</style>
