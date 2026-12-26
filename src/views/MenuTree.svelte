<!-- MPMB's bookmarks as a menu: groups open in place, entries run their script. -->
<script module lang="ts">
  /** An entry's id for the way back. */
  export const menuPathId = (path: string[]): string => path.map((name) => name.trim()).join(' > ');
</script>

<script lang="ts">
  import type { MenuNode } from '../worker/protocol.ts';
  import type { Return } from '../popups/back.ts';
  import MenuTree from './MenuTree.svelte';

  interface Props {
    nodes: MenuNode[];
    /** Names from the top of MPMB's bookmarks down to these nodes. */
    path: string[];
    disabled: boolean;
    run: (path: string[]) => void;
    /** The menu's way back; an entry's id here is its path. */
    wayBack: Return;
    /** The entry it leads back to: the groups around it are open. */
    from: string | null;
  }

  let { nodes, path, disabled, run, wayBack, from }: Props = $props();

  const idOf = (node: MenuNode): string => menuPathId([...path, node.name]);
  const cameFrom = (group: MenuNode): boolean => `${from} > `.startsWith(`${idOf(group)} > `);
</script>

<ul>
  {#each nodes as node, i (i)}
    <li>
      {#if node.children.length}
        <details open={cameFrom(node)}>
          <summary>{node.name.trim()}</summary>
          {#if node.action}
            <button
              type="button"
              class="boxed"
              {disabled}
              onclick={() => run([...path, node.name])}
              {@attach wayBack.entry(idOf(node))}
            >
              {node.name.trim()}
            </button>
          {/if}
          <MenuTree nodes={node.children} path={[...path, node.name]} {disabled} {run} {wayBack} {from} />
        </details>
      {:else if node.action}
        <button
          type="button"
          class="boxed"
          {disabled}
          onclick={() => run([...path, node.name])}
          {@attach wayBack.entry(idOf(node))}
        >
          {node.name.trim()}
        </button>
      {:else}
        <span>{node.name.trim()}</span>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0 0 0 1rem;
  }

  summary {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    cursor: pointer;
    font-weight: 600;
  }

  summary::before {
    content: '▸';
    width: 1.25rem;
    color: var(--ink-muted);
  }

  details[open] > summary::before {
    content: '▾';
  }

  button {
    min-height: var(--tap);
    width: 100%;
    border: 0;
    border-radius: 0.375rem;
    background: none;
    color: var(--accent);
    font: inherit;
    text-align: left;
    padding: 0 0.5rem 0 1.25rem;
    cursor: pointer;
  }

  button:not(:disabled):hover {
    background: var(--hover);
  }

  button:disabled {
    color: var(--ink-muted);
    cursor: default;
  }

  span {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    padding-left: 1.25rem;
    color: var(--ink-muted);
  }
</style>
