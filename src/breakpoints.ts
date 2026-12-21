// The window widths where the layout changes, in CSS pixels. CSS can't read them: a component's media query repeats the
// number ("max-width: 699px" or "width < 700px" for `phone`), and test/breakpoint-guard.test.ts fails on one that isn't
// here. A new width needs a reason; most layouts should follow one of these, or their own container's width (@container).
export const BREAKPOINTS = {
  /** Below: a narrow phone, where two things side by side no longer fit. */
  narrowPhone: 500,
  /** Below: a window's own columns go under each other. */
  smallWindow: 600,
  /** Below, 600 included: an attack's boxes in the Edit mode take two lines. */
  attackRows: 601,
  /** Below: the phone layout, with the tabs at the bottom and the hit points as a strip. */
  phone: 700,
  /** Below: the fight screen in one column. */
  fight: 760,
  /** Below: the Build screen's lists in fewer columns. */
  buildLists: 900,
  /** Below: the DM view and the Build screen without their side column. */
  sideColumn: 1000,
  /** From here the play view has three columns; below, the checks are a tab. */
  threeColumns: 1100,
} as const;

/** The media query for widths below a breakpoint, for `matchMedia`; the same as "max-width" one pixel less in CSS. */
export const below = (width: number): string => `(max-width: ${width - 1}px)`;
