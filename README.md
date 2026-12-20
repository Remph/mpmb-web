# MPMB Web

Build and play D&D 5.5e (2024) characters in the browser. Underneath runs
[MorePurpleMoreBetter's Character Record Sheet](https://github.com/morepurplemorebetter/2024_MPMBs-Character-Record-Sheet),
so it behaves like MPMB's PDF, without Adobe Acrobat.

**Open it: <https://remph.de/mpmb/>**

MPMB Web is an unofficial fan project, not affiliated with or endorsed by MorePurpleMoreBetter (Joost Wijnen). Get
the PDF sheets from MPMB directly: [MPMB's website](https://www.flapkan.com/download/#charactersheets) or
[MPMB's Patreon](https://www.patreon.com/morepurplemorebetter).

## How to use it

1. Open the app on a laptop or tablet (phones work too).
2. Start a new character, or import a filled MPMB PDF (Colorful A4 v24.2.1).
3. Build it: class, species, background, feats, spells and gear.
4. Play it: tap a check, an attack or a spell to roll it; track hit points, spell slots and rests.

Your characters stay in your browser. Save a backup file now and then. With a code from your group's sync service,
they follow you to every device.

Also: print on A4 or fill a blank MPMB PDF, use it offline once opened, switch on house rules, and add your own MPMB
add-on scripts. The full list is in [docs/features.md](docs/features.md).

Still in development. It was built for one play group first, so it fits a group of a few players with laptops and
tablets best.

## Develop

Node 22 and pnpm 10: `pnpm install`, then `pnpm dev`. Commands and where things are:
[docs/development.md](docs/development.md). How it goes live: [docs/deploy.md](docs/deploy.md).

## Host it yourself

A static site plus a few required headers, and an optional sync service: [docs/self-hosting.md](docs/self-hosting.md).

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
- Font: [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute (SIL Open
  Font License 1.1).

MPMB Web is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License
as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
See [LICENSE](LICENSE).
