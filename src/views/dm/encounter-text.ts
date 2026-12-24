// How an encounter reads where only a line of it shows: in a part of a session.
import type { Encounter } from '../../dm/encounter.ts';
import type { Monster } from '../../dm/monster.ts';
import { isUnnamed } from '../../dm/texts.ts';

/** "4 × Bandit, Bandit Captain"; empty without monsters. */
export const monstersText = (
  { monsters }: Pick<Encounter, 'monsters'>,
  find: (id: string) => Monster | undefined,
): string =>
  monsters
    .flatMap(({ monsterId, count }) => {
      const name = find(monsterId)?.name;
      return name ? [`${count > 1 ? `${count} × ` : ''}${name}`] : [];
    })
    .join(', ');

/** Its name; one that never got a name says its monsters too, or a list of them would read "New encounter" throughout. */
export function encounterText(
  encounter: Pick<Encounter, 'name' | 'monsters'>,
  find: (id: string) => Monster | undefined,
): string {
  const monsters = isUnnamed(encounter.name, 'untitled') ? monstersText(encounter, find) : '';
  return monsters ? `${encounter.name} · ${monsters}` : encounter.name;
}
