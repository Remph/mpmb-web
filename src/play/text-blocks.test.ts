// RichText's blocks: names kept with their text, MPMB's tab tables as tables.
import { describe, expect, it } from 'vitest';
import { namedLines, textBlocks, withTables } from './text-blocks.ts';
import type { TextBlock } from './text-blocks.ts';

/** Each block as plain text: a group's lines joined by " | ", a table's rows as cells joined by " ¦ ". */
const shape = (blocks: TextBlock[]): string[] =>
  blocks.map((block) =>
    block.kind === 'table'
      ? `table${block.gap ? ' (gap)' : ''}: ${block.rows.map((row) => row.map((cell) => cell.map((run) => run.text).join('')).join(' ¦ ')).join(' / ')}`
      : block.lines
          .map(({ line }) => ('heading' in line ? `# ${line.heading}` : line.runs.map((run) => run.text).join('')))
          .join(' | '),
  );

describe('text blocks', () => {
  it("keeps a heading and a feature's name line with the line after them", () => {
    const text = [
      '**Paladin, level 9:**',
      '#◆ Aura of Protection# (Paladin 6, SRD 111) **[3-m aura]**',
      'While within my aura, my allies and I add my Charisma modifier to saves.',
      'A second paragraph stands alone.',
      '#◆ Faithful Steed# (Paladin 5, SRD 111)',
      'I always have *Find Steed* prepared.',
    ].join('\n');
    expect(shape(textBlocks(text))).toEqual([
      '# Paladin, level 9 | ◆ Aura of Protection(Paladin 6, SRD 111)3-m aura | While within my aura, my allies and I add my Charisma modifier to saves.',
      'A second paragraph stands alone.',
      '◆ Faithful Steed(Paladin 5, SRD 111) | I always have Find Steed prepared.',
    ]);
  });

  it('names the feature each line belongs to, for the Choose Feature link', () => {
    const blocks = textBlocks('#◆ Fighting Style# (Paladin 2)\nPick one.\nMore text.\n**Species**\nPlain.');
    const features = blocks.flatMap((block) => (block.kind === 'lines' ? block.lines.map((l) => l.feature) : []));
    expect(features).toEqual(['◆ Fighting Style', '◆ Fighting Style', '◆ Fighting Style', '', '']);
  });

  it("splits MPMB's tab lines into columns, a run of tabs being one column break", () => {
    const text =
      'Each lever works as shown below.\r\r**Lever**\t**Up**\t\t\t**Down**\r  1\tLegs extend\tLegs retract\r  2\tShutter opens\t\tShutter closes\rAfter the table.';
    expect(shape(textBlocks(text, true))).toEqual([
      'Each lever works as shown below.',
      'table (gap): Lever ¦ Up ¦ Down / 1 ¦ Legs extend ¦ Legs retract / 2 ¦ Shutter opens ¦ Shutter closes',
      'After the table.',
    ]);
    const header = textBlocks(text, true)[1];
    expect(header?.kind === 'table' && header.rows[0]?.[0]).toEqual([{ text: 'Lever', bold: true, italic: false }]);
  });

  it('starts a new table after a gap in notes, but not in feature text, which drops empty lines', () => {
    const text = 'a\tb\n\nc\td';
    expect(shape(textBlocks(text, true))).toEqual(['table: a ¦ b', 'table (gap): c ¦ d']);
    expect(shape(textBlocks(text))).toEqual(['table: a ¦ b / c ¦ d']);
  });

  it('closes a name line that stands right before a table on its own', () => {
    expect(shape(textBlocks('#◆ Staff# (Item)\nCost\tSpell\n0\tLight'))).toEqual([
      '◆ Staff(Item)',
      'table: Cost ¦ Spell / 0 ¦ Light',
    ]);
  });

  it('keeps a table with the title above it on paper, but not with a line of text', () => {
    const groups = (text: string) => withTables(textBlocks(text, true)).map((group) => shape(group));
    expect(groups('**Charges**\nCost\tSpell\n0\tLight\nAfter.')).toEqual([
      ['# Charges', 'table: Cost ¦ Spell / 0 ¦ Light'],
      ['After.'],
    ]);
    expect(groups('Each lever works like this.\n1\tLegs')).toEqual([
      ['Each lever works like this.'],
      ['table: 1 ¦ Legs'],
    ]);
  });

  it("reads a line typed with MPMB's mark as a name, but not a sentence", () => {
    expect(shape(textBlocks(namedLines('◆ Sure Footing\nNo difficult terrain.')))).toEqual([
      '◆ Sure Footing | No difficult terrain.',
    ]);
    expect(namedLines('◆ I walk on. Always.')).toBe('◆ I walk on. Always.');
    expect(namedLines('**◆ Lay on Hands** (Paladin 1)')).toBe('**◆ Lay on Hands** (Paladin 1)');
  });
});
