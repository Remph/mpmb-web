// Boxes for whole numbers: text boxes with the number keyboard (`inputmode="numeric"`), not `type="number"`. Chrome
// counts a focused number box up or down when the mouse wheel turns over it. A text box checks nothing by itself, so
// the limits a number box had (`min`, `max`, `step="1"`) are kept here.
import type { Attachment } from 'svelte/attachments';

/** Only digits. Try it: https://regex101.com/?regex=%5E%5Cd%2B%24&testString=12 */
const DIGITS = /^\d+$/;

/** The typed text as a whole number, or null for an empty box and for anything else ("lots", "1.5", "-3"). */
export function wholeNumber(text: string): number | null {
  const plain = text.trim();
  return DIGITS.test(plain) ? Number(plain) : null;
}

/** Whether a form may take the text: a whole number within the limits, or nothing (`required` asks for one). */
export function fitsWhole(text: string, min: number, max: number): boolean {
  if (!text.trim()) return true;
  const typed = wholeNumber(text);
  return typed !== null && typed >= min && typed <= max;
}

/** For a box in a form: with a text outside the limits the form isn't sent, and the browser shows `message` at the box. */
export function wholeWithin(min: number, max: number, message: string): Attachment<HTMLInputElement> {
  return (box) => {
    const check = (): void => box.setCustomValidity(fitsWhole(box.value, min, max) ? '' : message);
    check();
    box.addEventListener('input', check);
    return () => box.removeEventListener('input', check);
  };
}
