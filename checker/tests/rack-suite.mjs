import DataLoader from 'dataloader';
import { missing, outcome } from '@vanshika22/repopilot-check';

// Standalone ESM consumer. No source-relative or workspace imports.
export default function rackSuite(adapter) {
  if (!['keyed', 'stringify', 'partial', 'offline'].includes(adapter)) throw Error('Unknown adapter');
  return {
    id: 'rack',
    version: '1',
    adapter,
    revision: '1',
    oracleVersion: '1',
    stable: true,
    independent: true,
    fixedContext: true,
    unordered: true,
    duplicates: true,
    instrumentation: adapter === 'partial' ? 'partial' : 'complete',
    rows: [
      { key: 1, data: 'ready' },
      { key: 'other', data: 'idle' },
      { key: '1', data: '1' },
    ],
    missingKeys: ['unplugged'],
    target: '1',
    replacement: 1,
    oracle: (key, rows) => {
      const row = rows.find((r) => r.key === key);
      return row ? outcome(row.data) : missing;
    },
    createLoader: (batch, options) => new DataLoader(batch, options),
    create: (read) => async (keys) => {
      const rows = await read(keys);
      if (adapter === 'offline') {
        await read(keys);
        throw Error('No response');
      }
      const byKey = new Map(rows.map((row) => [row.key, row.data]));
      return keys.map((key) =>
        byKey.has(key) ? outcome(adapter === 'stringify' ? String(byKey.get(key)) : byKey.get(key)) : missing,
      );
    },
  };
}
