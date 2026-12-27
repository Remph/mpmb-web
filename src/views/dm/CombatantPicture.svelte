<!--
  The picture of someone in a fight: an NPC's own, else its monster's; a player has the letter. The icon speaks of the
  monster, not of the name it goes by here.
-->
<script lang="ts">
  import { isDown, type Combatant } from '../../dm/encounter.ts';
  import { monsterIcon } from '../../dm/icons.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import type { Monster } from '../../dm/monster.ts';
  import Picture from './Picture.svelte';

  interface Props {
    c: Combatant;
    find: (id: string) => Monster | undefined;
  }

  let { c, find }: Props = $props();
  const monster = $derived(c.monsterId ? find(c.monsterId) : undefined);
</script>

<Picture
  picture={c.picture ?? monsterPictures.of(c.monsterId)}
  icon={monsterIcon(monster?.name ?? c.name, monster?.kind ?? '')}
  player={c.kind === 'player' ? c.name : undefined}
  down={isDown(c)}
/>
