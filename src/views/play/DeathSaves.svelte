<!--
  The three successes and three failures of the death saving throws, for the character's hit points and a companion's.
  In the phone's strip (a grid) they take the whole width.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import type { HitPoints } from '../../play/read.ts';
  import type { DeathSave } from '../../play/rules.ts';

  interface Props {
    saves: HitPoints['deathSaves'];
    disabled: boolean;
    ontick: (kind: DeathSave, box: number) => void;
    t: Texts;
  }

  let { saves, disabled, ontick, t }: Props = $props();
</script>

<div class="death">
  <span class="label">{t.deathSaves}</span>
  {#each [['Success', t.successes, saves.successes], ['Fail', t.failures, saves.failures]] as const as [kind, label, count] (kind)}
    <span class="saves" role="group" aria-label={label}>
      <span class="muted">{label}</span>
      {#each [1, 2, 3] as n (n)}
        <button
          type="button"
          class={['box', { fail: kind === 'Fail' }]}
          aria-pressed={n <= count}
          aria-label={`${label} ${n}`}
          {disabled}
          onclick={() => ontick(kind, n)}
        ></button>
      {/each}
    </span>
  {/each}
</div>

<style>
  .death {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.75rem;
    margin-top: var(--death-saves-gap, 0.5rem);
  }

  .muted,
  .label {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .label {
    flex-basis: 100%;
  }

  .saves {
    display: inline-flex;
    align-items: center;
  }

  .box {
    width: var(--tap);
    padding: 0;
    border: 0;
    background: none;
    display: grid;
    place-items: center;
  }

  .box::before {
    content: '';
    width: 1.125rem;
    height: 1.125rem;
    border: 2px solid var(--ok);
    border-radius: 0.25rem;
  }

  .box.fail::before {
    border-color: var(--hp);
  }

  .box[aria-pressed='true']::before {
    background: var(--ok);
  }

  .box.fail[aria-pressed='true']::before {
    background: var(--hp);
  }
</style>
