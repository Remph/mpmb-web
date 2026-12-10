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

  set(change: Partial<DmSettings>): void {
    this.current = { ...this.current, ...change };
    try {
      localStorage.setItem(DM_SETTINGS_KEY, JSON.stringify(this.current));
    } catch {
      // Not remembered, but the change still shows for this visit.
    }
  }
}

export const dmSettings = new DmSettingsState();
