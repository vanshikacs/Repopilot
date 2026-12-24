import DataLoader from 'dataloader';
import { missing, outcome } from '@vanshika22/repopilot-check';
import { parent, corrected } from './upstream/resolver.mjs';

export const keys = ['A', 'B', 'C', 'D'];
const revisions = {
  parent: [parent, 'ce63fd09eff5c87e4a1742ffda3d1ad4d802013f'],
  corrected: [corrected, 'd3873974989da99649c86297d9ffea64a5b72b62'],
};

export default function suite(adapter) {
  const [resolver, revision] = revisions[adapter];
  return {
    id: 'france-vae-candidacy',
    version: '1',
    oracleVersion: '1',
    adapter,
    revision,
    rows: keys.map((key) => ({ key, data: 'pending' })),
    target: 'B',
    replacement: 'decided',
    missingKeys: [],
    independent: true,
    stable: true,
    unordered: true,
    duplicates: true,
    fixedContext: true,
    instrumentation: 'complete',
    oracle(key, rows) {
      const status = new Map(rows.map((row) => [row.key, row.data]));
      return status.has(key) ? outcome(status.get(key), key) : missing;
    },
    createLoader: (batch, options) => new DataLoader(batch, options),
    create(read) {
      const load = resolver(async ({ candidacyIds }) =>
        (await read(candidacyIds)).map((row) => ({ id: row.key, status: row.data })),
      );
      return async (ids) => {
        const rows = await load(ids.map((candidacyId) => ({ obj: { candidacyId } })));
        return rows.map((row) => (row ? outcome(row.status, row.id) : missing));
      };
    },
  };
}
