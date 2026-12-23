// How RichText groups MPMB's feature and notes text into blocks: lines kept together so a name never ends a
// column or page alone, and MPMB's tab tables shown as tables. Kept out of the component so it can be tested.
import { featureLine, spacedLines, textRuns } from './read.ts';
import type { FeatureLine, TextRun } from './read.ts';

/** One line of text, with what RichText needs to draw it. */
export interface TextLine {
  line: FeatureLine;
  /** One or more empty lines stood above it (only where gaps are shown: a player's notes). */
  gap: boolean;
  /** The feature this line belongs to: its own name or the last one above it ('' under a heading). */
  feature: string;
}

/**
 * What RichText draws: lines that must stay together (a heading or a feature's name and the line after it),
 * or a table that MPMB wrote with tabs. A group of one line is just that line.
 */
export type TextBlock = { kind: 'lines'; lines: TextLine[] } | { kind: 'table'; gap: boolean; rows: TextRun[][][] };

// MPMB lines up its small tables with tabs, padding a short cell with more tabs to reach the next stop
// ("**Lever**\t**Up**\t\t\t**Down**"), so a run of tabs is one column break. Try it:
// https://regex101.com/?regex=%5Ct%2B&testString=1%09Legs%20extend%09%09Legs%20retract
const TABS = /\t+/;

/**
 * A name a player typed with MPMB's mark but without its stars: "◆ Sure Footing", alone on its line and no sentence.
 * Try it: https://regex101.com/?regex=%5E%E2%97%86%20%28%5B%5E*%23.%5Cr%5Cn%5D%7B1%2C60%7D%29%24&flags=gm&testString=%E2%97%86%20Sure%20Footing
 */
const TYPED_NAME = /^◆ ([^*#.\r\n]{1,60})$/gm;

/** The text with such lines marked as names, like MPMB's own ("**◆ Sure Footing**"). */
export const namedLines = (text: string): string => text.replace(TYPED_NAME, '**◆ $1**');

/** A line that leads into the next one: a heading or a feature's name line. */
const leads = (line: FeatureLine): boolean => 'heading' in line || line.runs.some((run) => run.role === 'name');

/** The blocks so far, the lines still waiting for the line they lead into, and the feature they belong to. */
interface Walk {
  blocks: TextBlock[];
  open: TextLine[];
  feature: string;
}

const flush = (walk: Walk): TextBlock[] =>
  walk.open.length ? [...walk.blocks, { kind: 'lines', lines: walk.open }] : walk.blocks;

/** A tab line: a row of the table just above it, or a new table after other text or a gap. */
function addRow(walk: Walk, line: string, gap: boolean): Walk {
  const row = line
    .trim()
    .split(TABS)
    .map((cell) => textRuns(cell.trim()));
  const blocks = flush(walk);
  const last = blocks.at(-1);
  const rows = last?.kind === 'table' && !gap ? [...last.rows, row] : null;
  return {
    ...walk,
    open: [],
    blocks: rows
      ? [...blocks.slice(0, -1), { kind: 'table', gap: last?.kind === 'table' && last.gap, rows }]
      : [...blocks, { kind: 'table', gap, rows: [row] }],
  };
}

/** A text line: it joins the lines that lead into it, and the group closes unless it leads on itself. */
function addLine(walk: Walk, text: string, gap: boolean): Walk {
  const line = featureLine(text);
  const own = 'runs' in line ? line.runs.find((run) => run.role === 'name')?.text : undefined;
  const feature = own ?? ('heading' in line ? '' : walk.feature);
  const open = [...walk.open, { line, gap, feature }];
  return leads(line) ? { ...walk, open, feature } : { blocks: flush({ ...walk, open }), open: [], feature };
}

/**
 * The text as blocks. Headings and name lines join the line after them, so a page or column break never
 * falls between them (Firefox ignores `break-after: avoid` there; a block with `break-inside: avoid` holds).
 * Lines with a tab become table rows, one cell per run of tabs; a gap or a line without a tab ends the table.
 */
export function textBlocks(text: string, gaps = false): TextBlock[] {
  const start: Walk = { blocks: [], open: [], feature: '' };
  return flush(
    spacedLines(text).reduce(
      (walk, { line, gap }) => (line.includes('\t') ? addRow : addLine)(walk, line, gaps && gap),
      start,
    ),
  );
}

/**
 * The blocks for paper, where a table's title goes with its table: each group stays on one page or column. Only a
 * title that stands alone joins (a line of text before a table can stand at a page's end).
 */
export const withTables = (blocks: TextBlock[]): TextBlock[][] =>
  blocks.reduce<TextBlock[][]>((groups, block) => {
    const above = groups.at(-1);
    const title = above?.length === 1 ? above[0] : undefined;
    const last = title?.kind === 'lines' ? title.lines.at(-1) : undefined;
    return block.kind === 'table' && above && last && leads(last.line)
      ? [...groups.slice(0, -1), [...above, block]]
      : [...groups, [block]];
  }, []);
