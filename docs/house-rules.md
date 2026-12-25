# Add a house rule

Your table plays by a rule the app doesn't know? In your own copy of MPMB Web you can add it: a folder, a line in a list,
and the place where the rule does something. It then has its switch in the **Homebrew rules** window, off until a player
turns it on.

You need the app running on your computer ([Develop](development.md)) and a little TypeScript.

**New content is easier.** A species, a feat, a spell or a magic item needs no change to the app: write or download an
add-on script for MPMB's sheet and load it on the character. This page is for rules that change how the app plays.

## An example

A table levels up by milestones, so nobody wants to see experience points. The rule hides their card on the Profile tab.

### 1. Describe it

Make a folder in `src/homebrew/` with a `rule.ts`. Here it is `src/homebrew/milestones/rule.ts`:

```ts
// Levels come at milestones, so the Profile tab doesn't show experience points. The sheet keeps them.
import { houseRule } from '../house-rule.ts';

export const milestones = houseRule({
  key: 'milestones',
  texts: {
    en: {
      title: 'Levels at milestones',
      line: 'Hides experience points on the Profile tab. The sheet keeps them.',
    },
    de: {
      title: 'Stufen nach Meilensteinen',
      line: 'Blendet die Erfahrungspunkte im Profil-Reiter aus. Der Bogen behält sie.',
    },
  },
});
```

- **`key`** is the name the browser remembers the switch under. Pick it once: with a new name, the rule is off again for
  everybody.
- **`title` and `line`** are what the Homebrew rules window shows. Add more texts for the rule's own buttons if you need
  them. German must have the same ones as English, or `pnpm check` complains.

### 2. Put it on the list

In `src/homebrew/rules.ts`, import the rule and add it to `HOUSE_RULES`. The window shows the rules in that order.

```ts
import { milestones } from './milestones/rule.ts';

export const HOUSE_RULES = [ultCharges, noAmmo, shortRestHalfHp, backgroundAnywhere, doubleEdge, milestones] as const;
```

The switch works now, and the browser remembers it. It only doesn't do anything yet.

### 3. Let it do something

Ask for the switch where the rule matters: `homebrew.switches.<key>`. The experience card is in
`src/views/play/ProfileTab.svelte`:

```svelte
<script lang="ts">
  import { homebrew } from '../../homebrew/switches.svelte.ts';
</script>

{#if !homebrew.switches.milestones}
  <Experience {fields} {disabled} {change} {t} />
{/if}
```

The page changes as soon as somebody taps the switch. When a player has separate rules for each campaign, the switch already
answers for the open character's one.

### 4. Test it

`pnpm test` already checks every rule on the list: its key is its own, and both languages are complete. Add a test for what
your rule works out, and look at it in the browser with the switch on and off. Then run `pnpm check`, `pnpm build` and
`pnpm format`.

## Rules to copy from

Pick the one that is closest to yours.

| Your rule …                      | Look at                | It acts in                                                                                                                                       |
| -------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| hides something                  | `no-ammo/`             | `src/views/play/CombatTab.svelte`                                                                                                                |
| changes a number                 | `short-rest-half-hp/`  | `shortRest` in `src/play/rules.ts`. `src/views/CharacterView.svelte` tells it whether the switch is on and says so in the question before a rest |
| allows more while building       | `background-anywhere/` | `src/views/build/AbilitiesStep.svelte` and `src/guide/progress.ts`, with its numbers in `bonus.ts`                                               |
| changes a roll                   | `double-edge/`         | `src/play/edge.ts` and `src/dice/dice.ts`, and every card that rolls                                                                             |
| has a card and values of its own | `ult-charges/`         | `src/views/play/Vitals.svelte` (the card), `CombatTab.svelte` (a tile), `src/views/print/PrintMain.svelte`                                       |

Keep what the rule works out in plain functions in its folder, with a test beside them, and let the `.svelte` files only show
it. A rule's own texts come from `ruleTexts(rule, t)`.

### When a rule remembers something

The switch belongs to the browser (or to a campaign in it). A value that belongs to a character, like the ult's charges, needs three more places:

1. `CharacterHomebrew` in `src/store/characters.ts`: its name and type.
2. `copyHomebrew` in the same file. It copies only what it knows, so a value missing there is lost with the next save.
3. A `set…` method in `src/session/homebrew.svelte.ts`.

Such values are saved with the character, in backup files and over sync too. They never go into the PDF. Read them with care
(`readUlt` shows how): an old or edited backup can hold anything.

## Good to know

- **The sheet stays MPMB's.** Hide a part instead of emptying its fields, and never change `vendor/mpmb/`. A character then
  still fits into the PDF, and into the app with the switch off.
- **Remove a rule** by taking it off the list and deleting its folder and the places that ask for it. A browser that had it on
  just ignores it.
- **Update your copy** by merging this repository's `main` into it. Your folder is never in the way, so there is little to
  sort out beyond the list and the places where the rule acts.
- **Might other tables play it too?** Then [open an issue](https://github.com/Remph/mpmb-web/issues/new)
  ([Contributing](../CONTRIBUTING.md) says how).
