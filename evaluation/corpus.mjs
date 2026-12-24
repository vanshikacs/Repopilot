import { KeyError, missing, outcome } from '../checker/dist/index.js';

// Descriptions and ground truth are passed to scoring only.
export const manifest = [
  ['registration', 'position', 'behaviour', 'Associate returned statuses by row position.'],
  ['registration', 'broadcast', 'behaviour', 'Copy the first observed status to all people.'],
  ['registration', 'pending', 'behaviour', 'Always project the initial payment status.'],
  ['registration', 'serial', 'cost', 'Read each registration individually.'],
  ['registration', 'map', 'valid', 'Index rows in a map before projection.'],
  ['registration', 'find', 'valid', 'Scan returned rows per occurrence.'],
  ['inventory', 'drop-zero', 'behaviour', 'Interpret zero stock as absence.'],
  ['inventory', 'default-zero', 'behaviour', 'Represent a missing product as zero stock.'],
  ['inventory', 'repeat', 'cost', 'Repeat the same backend read for diagnostics.'],
  ['inventory', 'backfill', 'both', 'Read missing SKUs again and invent zero stock.'],
  ['inventory', 'reverse-index', 'valid', 'Build the index from reversed backend rows.'],
  ['inventory', 'scan', 'valid', 'Look up each SKU in the sparse response.'],
  ['tenant', 'local-id', 'behaviour', 'Drop tenant identity from the secondary index.'],
  ['tenant', 'swallow', 'behaviour', 'Translate permission errors to missing records.'],
  ['tenant', 'stringify-null', 'behaviour', 'Stringify valid null profile values.'],
  ['tenant', 'retry-errors', 'cost', 'Repeat a read for every denied slot.'],
  ['tenant', 'scoped-index', 'valid', 'Index by canonical tenant and local ID.'],
  ['tenant', 'scoped-scan', 'valid', 'Compare the full canonical identity during traversal.'],
];
const scoped = (tenant, id) => JSON.stringify([tenant, id]);
const fixtures = {
  registration: {
    entries: [
      [101, 'pending'],
      [102, 'pending'],
      [103, 'pending'],
      [104, 'pending'],
    ],
    target: 102,
    replacement: 'paid',
    missing: [],
  },
  inventory: {
    entries: [
      ['pen', 0],
      ['book', 3],
      ['pad', 9],
    ],
    target: 'book',
    replacement: 2,
    missing: ['retired'],
  },
  tenant: {
    entries: [
      [scoped('a', 1), 'editor'],
      [scoped('b', 1), 'viewer'],
      [scoped('a', 2), null],
      [scoped('b', 3), { error: 'DENIED' }],
    ],
    target: scoped('b', 1),
    replacement: 'owner',
    missing: [scoped('a', 3)],
  },
};
export function suiteFor(family, mode) {
  const f = fixtures[family];
  const oracle = (key, rows) => {
    const row = rows.find((r) => r.key === key);
    if (!row) return missing;
    if (row.data?.error) return { kind: 'error', code: row.data.error };
    return outcome(row.data, key);
  };
  return {
    id: family,
    version: '1',
    adapter: mode,
    revision: '1',
    oracleVersion: '1',
    target: f.target,
    replacement: f.replacement,
    rows: f.entries.map(([key, data]) => ({ key, data })),
    missingKeys: f.missing,
    stable: true,
    independent: true,
    duplicates: true,
    fixedContext: true,
    unordered: true,
    instrumentation: 'complete',
    oracle,
    create: (read) => async (keys) => {
      const rows =
        mode === 'serial' ? (await Promise.all(keys.map((k) => read([k])))).flat() : await read(keys);
      if (mode === 'repeat') await read(keys);
      const indexKey = (k) => (mode === 'local-id' ? JSON.parse(k)[1] : k);
      const index = new Map(
        (mode === 'reverse-index' ? [...rows].reverse() : rows).map((r) => [indexKey(r.key), r]),
      );
      return Promise.all(
        keys.map(async (key, i) => {
          const row =
            mode === 'position'
              ? rows[i]
              : ['find', 'scan', 'scoped-scan'].includes(mode)
                ? rows.find((r) => r.key === key)
                : index.get(indexKey(key));
          if (!row) {
            if (mode === 'backfill') await read([key]);
            return ['backfill', 'default-zero'].includes(mode) ? outcome(0, key) : missing;
          }
          if (row.data?.error) {
            if (mode === 'retry-errors') await read([key]);
            return mode === 'swallow' ? missing : new KeyError(row.data.error);
          }
          if (mode === 'drop-zero' && row.data === 0) return missing;
          const value =
            mode === 'pending'
              ? 'pending'
              : mode === 'broadcast'
                ? rows[0].data
                : mode === 'stringify-null' && row.data === null
                  ? 'null'
                  : row.data;
          return outcome(value, key);
        }),
      );
    },
  };
}
