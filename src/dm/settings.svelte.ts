// The area's settings as the app's state; each change is kept for the next visit.
import { withChange, withFile, type FileSave } from './file-saves.ts';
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

  /** The settings as any tab stored them last. */
  private stored(): DmSettings {
    const text = readStored();
    return text === null ? this.current : parseSettings(text);
  }

  /**
   * Changes settings; the others are stored as they are by now, which another tab may have changed since this one read
   * them. A change inside one of them (who plays whom in one campaign) is a function of the stored settings. This tab
   * takes over only what it changes: another tab's open campaign isn't the one open here.
   */
  set(change: Partial<DmSettings> | ((stored: DmSettings) => Partial<DmSettings>)): void {
    const stored = this.stored();
    const changed = typeof change === 'function' ? change(stored) : change;
    this.current = { ...this.current, ...changed };
    try {
      localStorage.setItem(DM_SETTINGS_KEY, JSON.stringify({ ...stored, ...changed }));
    } catch {
      // Not remembered, but the change still shows for this visit.
    }
  }

  /** The first evening's steps are over for good, also when that was in another tab. */
  followFirstEvening(): void {
    if (parseSettings(readStored()).firstEvening === 'done') this.current = { ...this.current, firstEvening: 'done' };
  }

  /** A campaign was saved as a file, or loaded from one. */
  savedAsFile(id: string, file: FileSave): void {
    this.set(({ files }) => ({ files: withFile(files, id, file) }));
  }

  /**
   * Something that campaign files hold was changed: in one campaign, or for all of them (null: the own monsters and the
   * monsters' pictures). Stored only the first time after a save, as it is called on every change.
   */
  changedSinceFile(id: string | null): void {
    const { files } = this.stored();
    const now = withChange(files, id);
    if (now !== files) this.set({ files: now });
  }

  /** Another tab saved a campaign as a file, or changed one since. */
  followFiles(): void {
    this.current = { ...this.current, files: this.stored().files };
  }

  /** Which of the sync service's campaigns a campaign here is, as the game master answered. */
  answerCampaign(id: string, campaign: number): void {
    this.set(({ syncCampaigns }) => ({ syncCampaigns: { ...syncCampaigns, [id]: campaign } }));
  }
}

export const dmSettings = new DmSettingsState();
