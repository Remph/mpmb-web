/**
 * Where the focus goes when a window opens on a touch screen. The browser puts it on the first thing that takes it,
 * often a list's search box. On an iPad that brings up the keyboard over half the list, though most players tap an
 * entry without searching, and while the keyboard was up the window's X took several taps to close. So a search box
 * that got the focus only by being first gives it to the window itself; a tap on the box still opens the keyboard.
 * Fields a window focuses on purpose (`autofocus`) and fields for typing (names, numbers) keep it.
 */
export function holdsKeyboardBack(focused: Element | null, coarsePointer: boolean): boolean {
  if (!coarsePointer || !focused || focused.tagName !== 'INPUT') return false;
  const input = focused as HTMLInputElement;
  return input.type === 'search' && !input.autofocus;
}
