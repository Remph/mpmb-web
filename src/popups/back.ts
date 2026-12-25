/** The way back from a window to the menu it was opened from and took the place of (the Sheet menu, Settings, Look). */
import { fill, type Texts } from '../i18n.ts';

export interface Back {
  /** Where the arrow leads, for its tooltip and for who has it read aloud. */
  label: string;
  go: () => void;
}

export function backTo(to: string, go: () => void, t: Texts): Back {
  return { label: fill(t.backTo, { place: to }), go };
}
