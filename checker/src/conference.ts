import { missing, outcome } from './model.js';
import type { Case, Suite, Key } from './model.js';
export const implementations = ['positional', 'separate', 'keyed'] as const;
export type Implementation = (typeof implementations)[number];
export function conference(
  adapter: Implementation,
  keys: Key[] = [101, 102, 103, 104],
  replacement = 'paid',
): Suite<string> {
  if (!implementations.includes(adapter)) throw Error('Unknown adapter');
  return {
    id: 'conference',
    version: '1',
    oracleVersion: '1',
    adapter,
    revision: '1',
    rows: keys.map((key) => ({ key, data: 'pending' })),
    target: keys[1],
    replacement,
    missingKeys: [],
    stable: true,
    fixedContext: true,
    independent: true,
    unordered: true,
    duplicates: true,
    instrumentation: 'complete',
    oracle: (key, rows) => {
      const row = rows.find((r) => r.key === key);
      return row ? outcome(row.data, key) : missing;
    },
    create: (read) => async (requested) => {
      if (adapter === 'separate')
        return Promise.all(
          requested.map(async (k) => {
            const [row] = await read([k]);
            return row ? outcome(row.data, k) : missing;
          }),
        );
      const rows = await read(requested);
      const byKey = new Map(rows.map((r) => [r.key, r]));
      return requested.map((k, i) => {
        const row = adapter === 'keyed' ? byKey.get(k) : rows[i];
        return row ? outcome(row.data, k) : missing;
      });
    },
  };
}
export function example<T>(s: Suite<T>, size = 2, ordered = false): Case {
  const delivery = s.rows.map((r) => r.key);
  if (!ordered && delivery.length >= 2) [delivery[0], delivery[1]] = [delivery[1], delivery[0]];
  const slots = s.rows.map((r, id) => ({ id, key: r.key })).slice(0, size);
  const targetIndex = s.rows.findIndex((r) => r.key === s.target);
  if (slots.length && targetIndex >= 0 && !slots.some((x) => x.key === s.target))
    slots[slots.length - 1] = { key: s.target, id: targetIndex };
  return {
    slots,
    delivery,
    cache: true,
    limit: null,
    paired: true,
  };
}
