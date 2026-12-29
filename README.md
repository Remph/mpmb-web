<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme-header-dark.webp">
    <img src="docs/images/readme-header-light.webp" alt="MPMB Web" width="400">
  </picture>
</h1>

<p align="center">
  <b>MPMB's D&amp;D 5.5e (2024) character sheet, in your browser. No Acrobat needed.</b><br>
  Build a character, roll from the sheet, share the loot and run the fight, on a laptop, tablet or phone.
</p>

<p align="center">
  <b><a href="https://remph.de/mpmb/">Open MPMB Web</a></b>
  &nbsp;·&nbsp; <a href="docs/features.md">Everything it does</a>
  &nbsp;·&nbsp; <a href="docs/self-hosting.md">Host it yourself</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme-sheet-dark.webp">
  <img src="docs/images/readme-sheet-light.webp" alt="The sheet of a level 10 paladin and warlock on a laptop: hit points, attacks, spell slots and skills, with a halberd attack just rolled for 23. In front of it a wizard's spells on a phone">
</picture>

> MPMB Web is an unofficial fan project, not affiliated with or endorsed by MorePurpleMoreBetter (Joost Wijnen). Get
> the PDF sheets from MPMB directly: [MPMB's website](https://www.flapkan.com/download/#charactersheets) or
> [MPMB's Patreon](https://www.patreon.com/morepurplemorebetter).

## Still MPMB's sheet

Underneath run the scripts of
[MorePurpleMoreBetter's Character Record Sheet](https://github.com/morepurplemorebetter/2024_MPMBs-Character-Record-Sheet),
unchanged. MPMB Web is a drop-in replacement for the PDF, and it stays one:

- **Bring your character.** Import a filled MPMB PDF, with the add-on scripts in it.
- **Take it back any time.** Fill a blank MPMB PDF and go on in Acrobat.
- **Keep your add-ons.** MPMB add-on scripts for more classes, species and spells load here too.
- **Same numbers.** Automatic tests compare every field of the reference characters with what Acrobat saved.

## What the browser adds

- **Tap to roll.** Checks, saves, attacks, damage and spells, with advantage and critical hits. Potions heal when you
  drink them.
- **A guide for new players.** Nine steps from an empty sheet to a first character, each choice explained.
- **Made for the table.** Spell slots, rests, conditions, Wild Shape and companions are a tap away. Rage and other
  effects switch on and off.
- **Every device.** A real phone layout, and it works offline once opened. With a code from your group's sync service,
  your characters follow you.
- **One party stash.** The group shares its items and gold in one list, the Lager. Take a magic item out and it is on your
  sheet.
- **Hard to lose.** Three restore points per character, and backup files whenever you like.
- **Your look.** Three themes, light and dark, in English and German.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme-phone-guide-dark.webp">
    <img src="docs/images/readme-phone-guide-light.webp" alt="The guide on a phone, step 2 of 9: what a class is, and a tip for new players" width="30%">
  </picture>
  &nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme-phone-lager-dark.webp">
    <img src="docs/images/readme-phone-lager-light.webp" alt="The Lager on a phone: the group's gold and its magic items, each with its rarity and who carries it" width="30%">
  </picture>
  &nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme-phone-handout-dark.webp">
    <img src="docs/images/readme-phone-handout-light.webp" alt="A hand-out on a phone: the game master offers a Cloak of Protection, with the buttons Pass and Want" width="30%">
  </picture>
</p>

## For the game master too

Keep a party, your session notes and encounters for each of your campaigns, with the SRD's monsters or your own stat
blocks pasted in, then run the fight: initiative, turns, hit points, conditions and loot. Hand out an item and every
player answers Want or Pass on their own device, with a roll-off if several want it. Players also see when it is their
turn. (Hand-outs and turns need the sync service.)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme-fight-dark.webp">
  <img src="docs/images/readme-fight-light.webp" alt="The game master's fight screen: the initiative order on the left, the owlbear whose turn it is with its hit points and actions in the middle, the party and the loot pile on the right">
</picture>

## Start playing

1. Open **<https://remph.de/mpmb/>**. There is no account and nothing to install.
2. Choose **New character**, or **Import PDF** for a filled sheet (Colorful or Printer Friendly, v24.2.2).
3. Play. Your characters stay in your browser, so save a backup file now and then.

It is still in development. It was built for one play group first, so it fits a few players with laptops and tablets
best.

## Use of AI

Most of the code was written with an LLM (Claude). I decide what gets built, read and review the source, test the app on
my own devices and can change the code myself.
MPMB's scripts are not part of that: they are Joost Wijnen's
work and run unchanged.

The assets are made by humans: icons, drawings and fonts come from the artists named in the credits or from me. Some are
adapted, for example recoloured or animated, but none are AI-generated.

## Develop and host

Node 26 and pnpm 10:

```sh
pnpm install
pnpm dev
```

- [Host it yourself](docs/self-hosting.md): your own copy is a static site, a build and an upload away.
- [Sync service](docs/sync-service.md): characters on every device and the shared Lager, on your own server. The one at
  remph.de is invite only.
- [Development](docs/development.md): commands, tests and where things are.
- [Deploy](docs/deploy.md): how remph.de/mpmb goes live.

Found a bug, have an idea or want to help? [Contributing](CONTRIBUTING.md) says how.

## Credits and licence

- Sheet logic and data: [MPMB's Character Record Sheet](https://github.com/morepurplemorebetter/2024_MPMBs-Character-Record-Sheet)
  by Joost Wijnen (morepurplemorebetter), Flapkan Productions, GPL-3.0.
- This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC,
  available at <https://www.dndbeyond.com/srd>. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0
  International License, available at <https://creativecommons.org/licenses/by/4.0/legalcode>. Only SRD content is
  included; other content stays in each player's browser, through their own add-on scripts. The game master's
  monsters are the SRD's stat blocks, changed into the app's own format (by `tools/make-srd-monsters.ts`, from
  [Open5e](https://github.com/open5e/open5e-api)'s copy of the SRD data and the SRD 5.2.1 PDF).
- Dungeons & Dragons is a trademark of Wizards of the Coast LLC. This project is unofficial.
- Icons for the app, its tabs, the start page's classes and the game master's monsters and items:
  [game-icons.net](https://game-icons.net), by Lorc, Delapouite, Skoll, Sbed, Caro Asercion, Carl Olsen, Cathelineau,
  DarkZaitzev, Lucas and Faithtoken, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
  `tools/make-picture-icons.ts` says who drew which. The app's own icon is Delapouite's d20 with the numbers left out.
- The line icons, such as the gear, the crosses and the arrows: [Feather](https://feathericons.com), © 2013-2023 Cole
  Bemis, [MIT](https://github.com/feathericons/feather/blob/main/LICENSE).
- The moon and flame logo in the credits is Remph's own drawing and not covered by the licence below: a copy of the app as
  it is may show it, a changed one leaves it out (`src/logo/`, `src/views/MadeBy.svelte`).
- Fonts: [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, and
  [Recursive](https://github.com/arrowtype/recursive) by Arrow Type for the Campfire theme's headings (both SIL Open Font
  License 1.1).

MPMB Web is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License
as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
See [LICENSE](LICENSE).
