// Supplemental probes, kept outside the frozen comparison.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { check } from '@vanshika22/repopilot-check';
import suite, { keys } from './candidacy.mjs';

const probes = [
  { name: 'missing row', request: ['absent', 'B'], overrides: { missingKeys: ['absent'] } },
  { name: 'uncached duplicates', request: ['B', 'B'], cache: false },
  { name: 'cached duplicates', request: ['B', 'B'] },
  { name: 'partial instrumentation', request: ['B'], overrides: { instrumentation: 'partial' } },
  { name: 'unstable source', request: ['B'], overrides: { stable: false } },
];
const records = [];
for (const adapter of ['parent', 'corrected']) {
  for (const probe of probes) {
    const s = { ...suite(adapter), ...probe.overrides };
    const input = {
      slots: probe.request.map((key, id) => ({ key, id })),
      paired: true,
      delivery: keys,
      limit: null,
      cache: probe.cache ?? true,
    };
    const { overall, details, coverage } = await check(s, { cases: [input] });
    records.push({ adapter, probe: probe.name, input, overall, details, coverage });
  }
}
writeFileSync('evidence/edges.json', JSON.stringify(records, null, 2) + '\n');
assert.deepEqual(
  records.map((row) => row.overall),
  ['error', 'error', 'pass', 'inconclusive', 'invalid', 'pass', 'pass', 'pass', 'inconclusive', 'invalid'],
);
