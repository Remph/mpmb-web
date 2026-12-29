// The small line icons on the app's controls: crosses, arrows, the tick, the filter, the three dots and the gear. All are
// Feather's (https://feathericons.com, v4.29.2, MIT licence; FEATHER_CREDIT in src/dm/icon-artists.ts names it in the
// About window), because the app takes only pictures made by people. Feather's lines and circles are written as one path
// each, on its grid of 24 x 24; the component that shows one sets its size and the line's width.
// Adding one: take it from Feather too. test/line-icons-guard.test.ts fails on a shape typed into a component.
export const LINE_ICONS = {
  /** x */
  cross: 'M18 6L6 18M6 6L18 18',
  /** arrow-left */
  back: 'M19 12H5M12 19L5 12L12 5',
  /** chevron-up */
  up: 'M18 15L12 9L6 15',
  /** chevron-down */
  down: 'M6 9L12 15L18 9',
  /** chevron-right */
  right: 'M9 18L15 12L9 6',
  /** check */
  tick: 'M20 6L9 17L4 12',
  /** filter */
  filter: 'M22 3L2 3L10 12.46L10 19L14 21L14 12.46z',
  /** more-horizontal */
  more: 'M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  /** settings */
  gear: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z',
} as const;
