// The sheet's extra notes pages: MPMB's template "ASnotes", a page with a title and two columns,
// which the player adds and removes with the page's menu button (MakeNotesMenu_NotesOptions). Each page's
// fields carry a prefix ("P5.ASnotes."), and MPMB lists the prefixes in "Template.extras.ASnotes"
// (",P5.ASnotes.", the first entry empty). MPMB itself writes some texts there too (a paladin's oath).
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import { valueOf } from './read.ts';
import type { FieldViews } from '../worker/views.ts';

/**
 * The sheet's own Notes box on its third page: the player's notes, and where MPMB writes the features chosen from a
 * list (metamagic, an invocation) with `toNotesPage` and `page3notes`.
 */
export const MAIN_NOTES = 'Extra.Notes';

const NOTES_PAGES_FIELD = 'Template.extras.ASnotes';
/** MPMB's default title of a notes page, which the app shows in the page's language. */
export const DEFAULT_NOTES_TITLE = 'Notes';

/** A notes page's fields, by its prefix ("" for the template page's own fields). */
export const notesFields = (prefix: string) => ({
  /** The page's heading. Read-only in Acrobat; the app keeps the player's name for the page here. */
  title: `${prefix}Text.Header.Notes2`,
  left: `${prefix}Notes.Left`,
  right: `${prefix}Notes.Right`,
  /** The page's menu button: "add page" and "remove page" (MPMB's own menu answers). */
  menu: `${prefix}Notes.Options`,
});

export interface NotesPage {
  prefix: string;
  /** As stored; MPMB's default is "Notes". */
  title: string;
  left: string;
  right: string;
}

export function readNotesPages(fields: FieldViews): NotesPage[] {
  return valueOf(fields, NOTES_PAGES_FIELD)
    .split(',')
    .filter((prefix) => prefix !== '' && notesFields(prefix).left in fields)
    .map((prefix) => {
      const f = notesFields(prefix);
      return {
        prefix,
        title: valueOf(fields, f.title).trim(),
        left: valueOf(fields, f.left),
        right: valueOf(fields, f.right),
      };
    });
}

/**
 * The button whose menu adds a page: the last page's, or, with no page left, the template's own one,
 * whose fields stay in the sheet (MPMB adds the first page with it too).
 */
export function addPageButton(pages: NotesPage[]): string {
  return notesFields(pages[pages.length - 1]?.prefix ?? '').menu;
}

/** A notes page's name: the player's, or its number, counted over all of the sheet's notes pages from 1. */
export const notesPageTitle = (title: string, n: number, t: Texts): string =>
  title && title !== DEFAULT_NOTES_TITLE ? title : fill(t.notesPageDefault, { n });

/** MPMB's menu answers on a notes page's button. */
export const ADD_PAGE = 'add page';
export const REMOVE_PAGE = 'remove page';
