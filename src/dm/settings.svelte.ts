// The area's settings as the app's state; each change is kept for the next visit.
import { DM_SETTINGS_KEY, parseSettings, type DmSettings } from './settings.ts';

function readStored(): string | null {
  try {
    return localStorage.getItem(DM_SETTINGS_KEY);
  } catch {
    return null;
  }
}

class DmSettingsState {
  current: DmSettings = $state(parseSettings(readStored()));

  /**
   * Changes settings; the others are stored as they are by now, which another tab may have changed since this one read
   * them. A change inside one of them (who plays whom in one campaign) is a function of the stored settings. This tab
   * takes over only what it changes: another tab's open campaign isn't the one open here.
   */
  set(change: Partial<DmSettings> | ((stored: DmSettings) => Partial<DmSettings>)): void {
    const text = readStored();
    const stored = text === null ? this.current : parseSettings(text);
    const changed = typeof change === 'function' ? change(stored) : change;
    this.current = { ...this.current, ...changed };
    try {
      localStorage.setItem(DM_SETTINGS_KEY, JSON.stringify({ ...stored, ...changed }));
    } catch {
      // Not remembered, but the change still shows for this visit.
    }
  }
}

export const dmSettings = new DmSettingsState();
