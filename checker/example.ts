import {
  assertChecked,
  check,
  missing,
  outcome,
  type Suite,
  type Read,
  type Key,
} from '@vanshika22/repopilot-check';

// This repository method can be replaced with the application's own batch function.
function stockRepository(read: Read<number>) {
  return async (keys: readonly Key[]) => {
    const records = await read(keys);
    const stock = new Map(records.map((r) => [r.key, r.data]));
    return keys.map((k) => (stock.has(k) ? outcome(stock.get(k)!) : missing));
  };
}
const inventory: Suite<number> = {
  id: 'stock',
  version: '1',
  adapter: 'inventory-repository',
  revision: '1',
  oracleVersion: '1',
  rows: [
    { key: 'book', data: 3 },
    { key: 'pen', data: 0 },
  ],
  target: 'book',
  replacement: 7,
  missingKeys: ['sold-out'],
  stable: true,
  independent: true,
  fixedContext: true,
  unordered: true,
  duplicates: true,
  instrumentation: 'complete',
  oracle: (key, rows) => {
    const item = rows.find((r) => r.key === key);
    return item ? outcome(item.data) : missing;
  },
  create: stockRepository,
};
assertChecked(await check(inventory, { seed: 42 }));
