// The samples of stored campaigns, for the tests that open them (README.md).
import fs from 'node:fs';
import path from 'node:path';

/** What the game master's area had stored in a browser. */
export interface StoredBrowser {
  databases: {
    name: string;
    version: number;
    stores: { name: string; keyPath: string; records: { id: string }[] }[];
  }[];
  localStorage: Record<string, string>;
}

export interface Sample {
  file: string;
  version: number;
  /** Counts the samples of one version: what is stored can gain a field without a new one. */
  revision: number;
  text: string;
}

/**
 * A sample's name. Groups: which kind, its format's version, its revision.
 * Matches "campaign-file-8.json" and "browser-4.1.json"; doesn't match "README.md".
 * Try it: https://regex101.com/?regex=%5E%28campaign-file%7Cbrowser%29-%28%5Cd%2B%29%28%3F%3A%5C.%28%5Cd%2B%29%29%3F%5C.json%24&testString=browser-4.1.json
 */
const SAMPLE = /^(campaign-file|browser)-(\d+)(?:\.(\d+))?\.json$/;

/** Every sample of a kind, the oldest format first. */
export function samples(kind: 'campaign-file' | 'browser'): Sample[] {
  return fs
    .readdirSync(import.meta.dirname)
    .flatMap((file): Sample[] => {
      const [, of, version, revision = 0] = SAMPLE.exec(file) ?? [];
      if (of !== kind) return [];
      const text = fs.readFileSync(path.join(import.meta.dirname, file), 'utf8');
      return [{ file, version: Number(version), revision: Number(revision), text }];
    })
    .sort((a, b) => a.version - b.version || a.revision - b.revision);
}

/** The records of one store of a sample, by their id. */
export function recordsIn(stored: StoredBrowser, database: string, store: string): { id: string }[] {
  const kept = stored.databases.find(({ name }) => name === database)?.stores.find(({ name }) => name === store);
  if (!kept) throw new Error(`The sample has no ${store} in ${database}`);
  return kept.records;
}
