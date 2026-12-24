// A row of tabs moves when another one opens: its line slides (`{@attach tabInk()}`) and the page it switches fades in
// (`{@attach tabPage(…)}`). Both are written by hand at every row, so a new row that forgets them simply changes at once
// and nothing else fails. These tests find that.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'svelte/compiler';
import { expect, test } from 'vitest';

interface Tag {
  name: string;
  classes: string;
  /** What its `{@attach …}` tags name: `tabInk` for `{@attach tabInk()}`. */
  attached: string[];
}

/** Every element and component in a component's markup, found by walking its syntax tree. */
function tags(source: string): Tag[] {
  const found: Tag[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const { type, name, attributes } = node as { type?: string; name?: string; attributes?: unknown[] };
    if ((type === 'RegularElement' || type === 'Component') && name && attributes) {
      const own = attributes as { type: string; name: string; start: number; end: number }[];
      found.push({
        name,
        classes: own
          .filter((one) => one.type === 'Attribute' && one.name === 'class')
          .map((one) => source.slice(one.start, one.end))
          .join(' '),
        attached: own
          .filter((one) => one.type === 'AttachTag')
          .map((one) => /^\{@attach\s+(\w+)/.exec(source.slice(one.start, one.end))?.[1] ?? ''),
      });
    }
    Object.values(node).forEach(walk);
  };
  walk(parse(source, { modern: true }).fragment);
  return found;
}

const components = fs
  .readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.svelte'))
  .map((file) => ({ file: path.basename(file), tags: tags(fs.readFileSync(path.join('src', file), 'utf8')) }));

const isRow = (tag: Tag): boolean => tag.classes.includes('line-tabs');
/** A class that never changes: one plain text, no `{…}` in it. */
const isFixed = (classes: string): boolean => !classes.includes('{');
const rows = components.filter((component) => component.tags.some(isRow));

test('every row of tabs slides its line', () => {
  expect(rows.map((row) => row.file)).toContain('DmView.svelte');
  const still = rows.filter((row) => row.tags.some((tag) => isRow(tag) && !tag.attached.includes('tabInk')));
  expect(still.map((row) => row.file)).toEqual([]);
});

// The line's own class (`inked`) comes from a script. Svelte writes all of an element's classes anew when one of them
// changes, so a row whose classes change would lose it and show the tab's own underline beside the sliding one.
test('a row whose line slides has fixed classes', () => {
  const inked = components.filter((one) => one.tags.some((tag) => tag.attached.includes('tabInk')));
  expect(inked.map((one) => one.file)).toContain('TabRow.svelte');
  const changing = inked.filter((one) =>
    one.tags.some((tag) => tag.attached.includes('tabInk') && !isFixed(tag.classes)),
  );
  expect(changing.map((one) => one.file)).toEqual([]);
});

test('what a row of tabs switches fades in, in the same component or in the one that uses the row', () => {
  const fades = (component: { tags: Tag[] }): boolean => component.tags.some((tag) => tag.attached.includes('tabPage'));
  const atOnce = rows
    .filter((row) => !fades(row))
    .flatMap((row) => {
      const users = components.filter((one) => one.tags.some((tag) => `${tag.name}.svelte` === row.file));
      return users.length ? users.filter((user) => !fades(user)) : [row];
    });
  expect(atOnce.map((component) => component.file)).toEqual([]);
});
