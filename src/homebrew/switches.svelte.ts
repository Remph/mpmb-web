// The homebrew switches: which house rules (rules.ts) are on. They count for this browser, like the language, so they sit
// in localStorage and not with a character. All are off until a player turns them on. A player with campaigns can split
// them: then each campaign has its own, and a character gets those of the campaign it plays in (per-campaign.ts).
import { parsePerCampaign, parseSwitches, placeOf, splitRules } from './per-campaign.ts';
import type { HomebrewSwitches, KnownCampaign, PerCampaign, RulePlace } from './per-campaign.ts';
import type { HomebrewKey } from './rules.ts';

const EVERYWHERE_KEY = 'mpmb-web.homebrew';
const PER_CAMPAIGN_KEY = 'mpmb-web.homebrew-campaigns';
const NO_CAMPAIGNS: readonly KnownCampaign[] = [];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function keep(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked (private mode): the switch still works until the page is closed.
  }
}

/** Who is asking: the app's session. Functions, so that what they read is followed. */
interface Asking {
  /** The player signed in to sync on this device, or null. */
  player: () => string | null;
  /** The open character's campaign setting, or null with no character open. */
  character: () => { campaign?: RulePlace } | null;
}

class Homebrew {
  private everywhere = $state.raw(parseSwitches(read(EVERYWHERE_KEY)));
  private perCampaign = $state.raw(parsePerCampaign(read(PER_CAMPAIGN_KEY)));
  private asking: Asking = { player: () => null, character: () => null };

  constructor() {
    // Another tab changed them: this one goes on with the same rules.
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', ({ key }) => {
      if (key === EVERYWHERE_KEY) this.everywhere = parseSwitches(read(key));
      if (key === PER_CAMPAIGN_KEY) this.perCampaign = parsePerCampaign(read(key));
    });
  }

  /** The session tells once who plays and what is open, before anything is on screen. */
  follow(asking: Asking): void {
    this.asking = asking;
  }

  /** Whether this device knows the player's campaigns, also when they have none. */
  get listed(): boolean {
    const player = this.asking.player();
    return player !== null && player === this.perCampaign.player;
  }

  /** The player's campaigns, oldest first; none without a sync code. */
  get campaigns(): readonly KnownCampaign[] {
    return this.listed ? this.perCampaign.campaigns : NO_CAMPAIGNS;
  }

  /** Whether each campaign has its own rules right now. Without campaigns there is nothing to split. */
  get split(): boolean {
    return this.perCampaign.split && this.campaigns.length > 0;
  }

  /** Whose rules the open character gets while they are split; null with none open. */
  get place(): RulePlace | null {
    const open = this.split ? this.asking.character() : null;
    return open && placeOf(open.campaign, this.campaigns);
  }

  /** Whether the open character plays in a campaign this device hasn't heard of: the list may be older than that. */
  get outdated(): boolean {
    const chosen = this.split ? this.asking.character()?.campaign : undefined;
    return typeof chosen === 'number' && this.place === 'none';
  }

  /** The rules that count now: for the open character, or for every character. */
  get switches(): HomebrewSwitches {
    return this.at(this.place);
  }

  /** The rules of a campaign, or for every character (null). */
  at(place: RulePlace | null): HomebrewSwitches {
    return (place === null ? undefined : this.perCampaign.rules[String(place)]) ?? this.everywhere;
  }

  set(key: HomebrewKey, on: boolean, place: RulePlace | null): void {
    if (place !== null) {
      this.change((now) => ({ ...now, rules: { ...now.rules, [place]: { ...this.at(place), [key]: on } } }));
      return;
    }
    this.everywhere = { ...this.everywhere, [key]: on };
    keep(EVERYWHERE_KEY, this.everywhere);
  }

  setSplit(on: boolean): void {
    this.change((now) => (on ? splitRules(now, this.everywhere) : { ...now, split: false }));
  }

  /** The service listed the player's campaigns. */
  heard(player: string, list: readonly KnownCampaign[]): void {
    const campaigns = list.map(({ id, name }) => ({ id, name }));
    this.change((now) => ({ ...now, player, campaigns }));
  }

  private change(to: (now: PerCampaign) => PerCampaign): void {
    const next = to(this.perCampaign);
    if (JSON.stringify(next) === JSON.stringify(this.perCampaign)) return;
    this.perCampaign = next;
    keep(PER_CAMPAIGN_KEY, next);
  }
}

/** One for the whole page: the start page and the play view read the same switches. */
export const homebrew = new Homebrew();
