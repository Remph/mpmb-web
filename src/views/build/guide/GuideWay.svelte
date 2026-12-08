<!--
  The guide's way on at the end of a step: what MPMB filled in (its Changes reminder, which the guide doesn't pop
  up), Back, how far the step is, and Next. Next is filled once the step is done; while the step's own button still
  waits ("Put them on the sheet", "Choose a class"), it is outlined, so there is one main action at a time.
-->
<script lang="ts">
  import type { Texts } from '../../../i18n.ts';

  interface Props {
    /** One muted line: "MPMB filled in: hit points, skill proficiencies." Empty: none. */
    filled: string;
    /** "✓ Fighter 1 chosen", "Still open: the scores". */
    state: string;
    done: boolean;
    /** "Next: Species". */
    next: string;
    onback: (() => void) | null;
    onnext: () => void;
    t: Texts;
  }

  let { filled, state, done, next, onback, onnext, t }: Props = $props();
</script>

<div class="way">
  {#if filled}<p class="filled" role="status">{filled}</p>{/if}
  {#if onback}
    <button type="button" class="back" onclick={onback}><span aria-hidden="true">‹</span> {t.guideBack}</button>
  {/if}
  <span class="state">{state}</span>
  <button type="button" class="next" class:primary={done} class:outlined={!done} onclick={onnext}
    >{next} <span aria-hidden="true">›</span></button
  >
</div>

<style>
  .way {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }

  .filled {
    flex: 1 1 100%;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
    line-height: 1.4;
  }

  .back {
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-weight: 600;
  }

  .state {
    flex: 1 1 12rem;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .next {
    min-width: 14rem;
    font-weight: 700;
  }

  .next.outlined {
    border-color: var(--accent);
    background: var(--surface);
    color: var(--accent);
  }

  /* Phones: Next a full thumb wide on a line of its own. */
  @media (max-width: 699px) {
    .next {
      flex: 1 1 100%;
      min-width: 0;
    }
  }
</style>
