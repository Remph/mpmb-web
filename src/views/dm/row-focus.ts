// Where the cursor goes when a list of typed rows gets a new one or loses one. The button pressed is gone or far from
// the row by then, and on an iPad the next name could only be typed after a tap, and after deleting the old one.
import { tick } from 'svelte';

/** Into a box that comes onto the page with this change, its text picked to be typed over. */
export async function pickText(box: () => HTMLInputElement | null | undefined): Promise<void> {
  // Once the box has its text (savesTyped): written after the selection, it would drop it.
  await tick();
  const found = box();
  found?.focus();
  found?.select();
}

/** After the row at `at` went: to the × that took its place, the last one, or `add` once the list is empty. */
export async function afterRow(
  list: HTMLElement | undefined,
  at: number,
  add: () => HTMLElement | undefined,
): Promise<void> {
  await tick();
  const left = list?.isConnected ? [...list.querySelectorAll<HTMLElement>('.x')] : [];
  (left[at] ?? left.at(-1) ?? add())?.focus();
}
