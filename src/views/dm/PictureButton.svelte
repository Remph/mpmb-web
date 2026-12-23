<!-- A picture that opens the window to choose another (PictureWindow.svelte). -->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { IconKey } from '../../dm/icons.ts';
  import type { Picture as Kept } from '../../dm/pictures.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Picture from './Picture.svelte';

  interface Props {
    name: string;
    picture: Kept | null;
    icon: IconKey;
    onopen: () => void;
    d: DmTexts;
  }

  let { name, picture, icon, onopen, d }: Props = $props();
</script>

<button
  type="button"
  class="boxed"
  aria-label={fill(d.changePictureOf, { name })}
  title={d.changePicture}
  onclick={onopen}
>
  <Picture {picture} {icon} />
</button>

<style>
  button {
    display: grid;
    flex: none;
    place-items: center;
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
  }

  @media (hover: hover) {
    button:hover {
      box-shadow: 0 0 0 2px var(--accent);
    }
  }
</style>
