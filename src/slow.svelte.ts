// Whether a wait takes long enough to say so. An answer usually comes within a blink; a line that shows and goes again
// right away would only flicker and push the buttons around.

const AFTER_MS = 1_000;

/** `now` turns true once `waiting` has been true for a second, and false with it. */
export function slow(waiting: () => boolean): { readonly now: boolean } {
  let now = $state(false);
  $effect(() => {
    if (!waiting()) return;
    const timer = setTimeout(() => (now = true), AFTER_MS);
    return () => {
      clearTimeout(timer);
      now = false;
    };
  });
  return {
    get now() {
      return now;
    },
  };
}
