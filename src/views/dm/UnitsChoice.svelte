<!-- Feet or metres in the stat blocks: the same words and order as a character's Sheet menu. -->
<script lang="ts">
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Choice from './Choice.svelte';

  let { d }: { d: DmTexts } = $props();
</script>

<Choice
  label={d.units}
  options={[
    { value: 'ft', label: d.imperial },
    { value: 'm', label: d.metric },
  ]}
  value={dmSettings.current.units}
  onpick={(units) => dmSettings.set({ units })}
/>
