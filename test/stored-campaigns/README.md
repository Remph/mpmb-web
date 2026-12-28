# Stored campaigns

Campaigns exactly as the app stored them, one sample per format. A game master's campaigns exist only in their browser
and in the files they saved, so every later version of the app must still open what an older one wrote. These samples
are what the tests open to prove it: `test/stored-campaigns.test.ts` (the stores and the campaign file) and
`e2e/stored-campaigns.spec.ts` (the whole app in a browser, through campaign, sessions, party, encounter and fight).

- `campaign-file-<version>.json`: a campaign file, as "Save the campaign" downloads it. The number is the file's `version`.
- `browser-<version>.json`: everything the game master's area keeps in a browser: its databases (campaigns, encounters,
  sessions, own monsters, a fight in its second round, pictures, add-on scripts) and its settings. The number is the
  version of the database `mpmb-web-dm`. `browser-4.1.json` is version 4 too, with fields that came without a new
  version: the fight's campaign, whose Lager a loot row went to, and in the settings which campaign on Sync is which.
  `browser-4.2.json` too, with the loot that a fight left at its encounter. `browser-4.3.json` too, with an initiative
  changed during the fight behind a terrain that had come already, and in the settings that the first evening is over.
  `browser-4.4.json` too, with when a campaign was last saved as a file in the settings.
  `browser-4.5.json` too, with the switch for rolled hit points in the settings. `browser-4.6.json` too, with where the
  fight's turns go ("Your turn"). `browser-4.7.json` too, with temporary hit points and a raised and a lowered maximum.

Every field the app can store is filled in. All names and texts are made up, the monsters are from the SRD.

**Nobody edits the samples**, neither by hand nor to make a test pass: people have campaigns that look just like them.

## When a test fails

- "What is stored has a new format": the version went up. Add the samples of the new format (below); the old ones stay.
- A field is missing after opening: the app expects something that stored campaigns don't have. Fill it in where they
  are read (`encounterOf` in `src/dm/encounter.ts` does that, `src/dm/file.ts` for the file), not in the sample.
- Something from the sample is gone or changed: opening or saving loses it. That is lost data for whoever has it.
  Only a format that moves something on purpose changes the test, which then says where it went.

## Adding the samples of a new format

1. Raise the version and teach the reading code the old format.
2. If there is something new to fill in, do it in `tools/make-dm-samples.ts`, which uses the app like a game master would.
3. Run `node tools/make-dm-samples.ts` (about half a minute, needs the browser tests' Firefox). It writes the versions
   that aren't there yet and never touches one that is.
4. Walk past the new things in the two tests.

New fields the old code can live without need no new version (a tab still open with the old app would refuse a newer
database). Then raise `REVISION` in the tool instead: the sample gets the version's next number after a dot.
