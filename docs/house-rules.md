# Add a house rule

Your table plays by a rule the app doesn't know? In your own copy of MPMB Web you can add it: a folder, a line in a list,
and the place where the rule does something. It then has its switch in the **Homebrew rules** window, off until a player
turns it on.

You need the app running on your computer ([Develop](development.md)) and a little TypeScript.

**New content is easier.** A species, a feat, a spell or a magic item needs no change to the app: write or download an
add-on script for MPMB's sheet and load it on the character. This page is for rules that change how the app plays.

## A small rule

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

## A rule with its own card

Some rules need more: something to tap in the play view, and a number the app remembers for each character. For that a rule
fills **parts** of the app. A part is a fixed place, so you don't change the app's own files for it.

| Part        | Where it shows                                                                          |
| ----------- | --------------------------------------------------------------------------------------- |
| `card`      | A card in the left column of the play view, under Defences                              |
| `tile`      | A tile on the Combat tab's Actions card, as an action, a bonus action or a reaction     |
| `shortRest` | A line in the question before a short rest, and what the rest then changes on the sheet |
| `printRow`  | A line under Limited features on the app's own print: a name and a count                |

The example: everybody has up to three luck tokens. They get a card with − and +, and a line on the print.

### 1. Describe it, with what it remembers

`src/homebrew/luck-tokens/rule.ts`:

```ts
// Luck tokens: a small pool each character spends to roll again.
import { houseRule } from '../house-rule.ts';

export const MAX_TOKENS = 3;

/** The tokens in a stored entry: whole, and 0 to 3 whatever an old or edited backup holds. */
export const readTokens = (stored: unknown): number =>
  typeof stored === 'number' && Number.isFinite(stored) ? Math.min(MAX_TOKENS, Math.max(0, Math.round(stored))) : 0;

export const luckTokens = houseRule({
  key: 'luckTokens',
  value: { name: 'luckTokens', read: readTokens },
  texts: {
    en: { title: 'Luck tokens', line: 'Each character has up to three. Spend one to roll again.' },
    de: { title: 'Glücksmarken', line: 'Jeder Charakter hat bis zu drei. Gib eine aus, um neu zu würfeln.' },
  },
});
```

- **`value.name`** is the name in the character's entry. Pick it once, like the key: with a new name, everybody's tokens are
  gone.
- **`value.read`** turns whatever is stored into a valid value. It also gives the start value, because at first nothing is
  stored.

The value can be a number, a text, a list or an object of those. It is saved with the character, in backup files and over sync too, and
stays there while the rule is off. It never goes into the PDF.

### 2. Draw the card

`src/homebrew/luck-tokens/LuckTokens.svelte`. A card gets the `value` and gives a new one to `onchange`:

```svelte
<!-- The luck tokens: − spends one, + gives one back. -->
<script lang="ts">
  import Stepper from '../../views/play/Stepper.svelte';
  import { ruleTexts } from '../house-rule.ts';
  import type { CardProps } from '../rule-parts.ts';
  import { luckTokens, MAX_TOKENS } from './rule.ts';

  let { value, disabled, onchange, t }: CardProps<number> = $props();

  const own = $derived(ruleTexts(luckTokens, t));
</script>

<section aria-labelledby="luck-title">
  <h2 id="luck-title">{own.title}</h2>
  <Stepper
    text={`${value} / ${MAX_TOKENS}`}
    name={own.title}
    canLess={value > 0}
    canMore={value < MAX_TOKENS}
    {disabled}
    onless={() => onchange(value - 1)}
    onmore={() => onchange(value + 1)}
    {t}
  />
</section>

<style>
  section {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.625rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }
</style>
```

Take colours from the theme (`var(--…)`, in `src/app.css`), so the card fits every look.

### 3. Say which parts it fills

`src/homebrew/luck-tokens/parts.ts`:

```ts
// Where the luck tokens show.
import { ruleParts } from '../rule-parts.ts';
import LuckTokens from './LuckTokens.svelte';
import { luckTokens, MAX_TOKENS } from './rule.ts';

export const luckTokensParts = ruleParts(luckTokens, {
  card: LuckTokens,
  printRow: (tokens, own) => ({ name: own.title, left: tokens, max: MAX_TOKENS }),
});
```

### 4. Put it on both lists

Add `luckTokens` to `HOUSE_RULES` in `src/homebrew/rules.ts`, as in the first example, and its parts to `RULE_PARTS` in
`src/homebrew/parts.ts`:

```ts
import { luckTokensParts } from './luck-tokens/parts.ts';

export const RULE_PARTS: readonly RuleParts[] = [ultChargesParts, shortRestHalfHpParts, luckTokensParts];
```

That's all: the card is there while the switch is on. `src/homebrew/rule-parts.ts` describes every part and what it can say.

## Rules to copy from

Pick the one that is closest to yours.

| Your rule …                                      | Look at                | It acts in                                                                                                                      |
| ------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| hides something                                  | `no-ammo/`             | `src/views/play/CombatTab.svelte`                                                                                               |
| adds to a short rest                             | `short-rest-half-hp/`  | its `parts.ts`, with the numbers in `half-hp.ts`                                                                                |
| has a card, a tile among the actions and a value | `ult-charges/`         | its `parts.ts`, with the card in `UltCharges.svelte` and the numbers in `ult.ts`                                                |
| allows more while building                       | `background-anywhere/` | `src/views/build/AbilitiesStep.svelte` and `src/guide/progress.ts`, with its numbers in `bonus.ts`                              |
| changes a roll                                   | `double-edge/`         | `src/play/edge.ts` and `src/dice/dice.ts`. `src/views/CharacterView.svelte` asks for the switch once, for every card that rolls |

Keep what the rule works out in plain functions in its folder, with a test beside them, and let the `.svelte` files only show
it. A rule's own texts come from `ruleTexts(rule, t)`.

Your rule needs a place that isn't a part yet? Ask for the switch there, as the first example does. If a second rule needs the
same place, make it a part: describe it in `src/homebrew/rule-parts.ts`, and let the view ask `src/homebrew/parts.ts` for it.

## Good to know

- **The sheet stays MPMB's.** Hide a part instead of emptying its fields, and never change `vendor/mpmb/`. A character then
  still fits into the PDF, and into the app with the switch off.
- **Remove a rule** by taking it off the lists and deleting its folder and the places that ask for it. A browser that had it on
  just ignores it. What it remembered goes when a character is next saved.
- **Update your copy** by merging this repository's `main` into it. Your folder is never in the way, so there is little to
  sort out beyond the lists and any place of the app you changed yourself.
- **Might other tables play it too?** Then [open an issue](https://github.com/Remph/mpmb-web/issues/new)
  ([Contributing](../CONTRIBUTING.md) says how).
