// Asking the browser to keep what the app stores in it: the characters, and the game master's campaigns.

/**
 * Asks the browser to keep the site's data even when the disk runs low; otherwise it may clear it
 * without asking. Firefox asks the player once; others decide by themselves. False when refused or
 * unknown, then backups matter even more.
 */
export async function keepStorage(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

let asked = false;

/**
 * After a save: asks once per visit. Asking on every save would bring Firefox's question back after each action when
 * it was dismissed.
 */
export function keepFromNowOn(): void {
  if (asked) return;
  asked = true;
  void keepStorage();
}
