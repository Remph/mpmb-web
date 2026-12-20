// A magic item's rarity as the Lager shows it: the rules' word in the player's language.
import type { Texts, UiKey } from '../../i18n.ts';
import type { Rarity } from '../../lager/lager.ts';

const WORDS: Record<Rarity, UiKey> = {
  common: 'rarityCommon',
  uncommon: 'rarityUncommon',
  rare: 'rarityRare',
  'very rare': 'rarityVeryRare',
  legendary: 'rarityLegendary',
  artifact: 'rarityArtifact',
};

/** "Very rare" / "Sehr selten"; '' (none set) is "No rarity". */
export const rarityWord = (rarity: Rarity | '', t: Texts): string => t[rarity ? WORDS[rarity] : 'lagerRarityNone'];
