import { readWeaponMarks } from '../../play/edge.ts';
import type { DoubleMarks, WeaponMarks } from '../../play/edge.ts';
import type { CharacterHomebrew } from '../../store/characters.ts';

/**
 * The marks that count for the open character. With the rule off no mark is double, so every card shows and rolls the
 * plain one that the PDF has too; what the character keeps isn't touched.
 */
export function marksInPlay(
  on: boolean,
  kept: Pick<CharacterHomebrew, 'doubleEdges' | 'weaponEdges'> | undefined,
): { doubles: DoubleMarks; weapons: WeaponMarks } {
  const weapons = readWeaponMarks(kept?.weaponEdges);
  if (on) return { doubles: kept?.doubleEdges ?? {}, weapons };
  return {
    doubles: {},
    weapons: Object.fromEntries(Object.entries(weapons).map(([weapon, { edge }]) => [weapon, { edge }])),
  };
}
