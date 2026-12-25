// What the app does with characters: import PDFs, keep them in the browser, open one, back up and
// restore. The views call these methods and draw the state; the engine runs in the worker behind
// EngineClient, and its pop-ups go to the PopUpStack.
//
// One object for the views, in layers, each a file in session/ that builds on the ones before it:
//   core.svelte.ts      the state, the storage, the worker, the notes, a save
//   import.ts           PDFs, new characters, moving a character between sheets
//   points.svelte.ts    restore points, the update onto a newer sheet and back
//   open.ts             opening and leaving a character; other tabs and devices
//   sheet.ts            changes on the open sheet and what the Build screen asks it
//   homebrew.svelte.ts  what the app keeps next to the sheet
//   files.ts            delete, back up, restore, fill a PDF, the sync's sign-in
import { SessionFiles } from './session/files.ts';

export { expected, readOnly } from './session/types.ts';
export type { Note, OpenCharacter, OtherScript, Step, StepsFrom } from './session/types.ts';

export class Session extends SessionFiles {}
