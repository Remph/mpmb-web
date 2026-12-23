// The portraits of the start page's slabs. The list itself only holds a small copy of each, too coarse for a slab, so
// the full picture is read from the character once the page shows.

/** The full pictures read so far, by character: coming back to the page shows them at once. */
const read = new Map<string, { thumb: string; src: string }>();

/** The full picture read earlier, unless the portrait has changed since. */
export function pictureRead(id: string, thumb: string): string | null {
  const known = read.get(id);
  return known?.thumb === thumb ? known.src : null;
}

/** Remembers a character's full picture beside the small one it belongs to. */
export function keepPicture(id: string, thumb: string, src: string): void {
  read.set(id, { thumb, src });
}
