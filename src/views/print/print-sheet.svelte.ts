// The print sheet, in a script of its own. It is loaded right after the character opens and not when it prints: Chrome
// loads nothing while it prints (pictures.ts).
import { OnDemand } from '../../on-demand.svelte.ts';

export const printSheet = new OnDemand(() => import('./PrintSheet.svelte'));
