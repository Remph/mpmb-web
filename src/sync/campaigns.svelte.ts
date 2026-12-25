// The campaigns this device's player plays in or runs, as the service last listed them: the character's Campaign
// setting offers them, and the Lager panel names the one it shows. Read when asked (the setting's window, the
// panel), not on a timer: the list only changes when the admin changes it.
import { SyncOffline, type Campaign, type SyncApi } from './api.ts';

/** off: no sync code here. offline: no answer (the last list, if any, stays). */
export type CampaignsStatus = 'off' | 'loading' | 'ready' | 'offline' | 'error';

export class CampaignList {
  list: Campaign[] | null = $state(null);
  status: CampaignsStatus = $state('off');
  /** The player the list belongs to: another player signing in on this device starts with none. */
  private of: string | null = null;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    private readonly player: () => string | null,
    /** Told each list the service sends, with whose it is. */
    private readonly heard: (player: string, list: Campaign[]) => void = () => {},
  ) {}

  /** The campaign with this id, when the list has it. */
  named(id: number): Campaign | undefined {
    return this.list?.find((campaign) => campaign.id === id);
  }

  /** Puts a list the service sent with another answer (an invite link opened). */
  put(list: Campaign[]): void {
    this.of = this.player();
    this.list = list;
    this.status = 'ready';
    if (this.of !== null) this.heard(this.of, list);
  }

  async refresh(): Promise<void> {
    const player = this.player();
    if (player === null) {
      this.list = null;
      this.status = 'off';
      return;
    }
    if (player !== this.of) this.list = null;
    this.of = player;
    if (!this.list) this.status = 'loading';
    try {
      const list = await this.api.campaigns();
      // Another player signed in while the answer was on its way: theirs has been asked for since.
      if (player !== this.of) return;
      this.list = list;
      this.status = 'ready';
      this.heard(player, list);
    } catch (error) {
      if (player !== this.of) return;
      this.status = error instanceof SyncOffline ? 'offline' : 'error';
    }
  }
}
