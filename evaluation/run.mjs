import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { manifest, suiteFor } from './corpus.mjs';

import { fixed, baseline, detect, searchBudget, shrinkBudget } from './detectors.mjs';
const quick = process.argv.includes('--quick');
const seeds = quick ? [773] : [773, 1847, 4909];
const detectors = [
  'ordinary examples',
  'handwritten',
  'fast-check',
  'RepoPilot',
  'without intervention',
  'without row disorder',
  'without cost',
];
const records = [];
for (const [family, variant, truth] of manifest) {
  if (quick && !['position', 'map', 'backfill', 'scoped-scan'].includes(variant)) continue;
  const s = suiteFor(family, variant);
  // Direct contract control against the independent oracle on an adversarial delivery.
  const control = fixed(s);
  control.delivery = s.rows.map((r) => r.key).reverse();
  const observed = await baseline(s, control);
  assert.deepEqual(
    observed,
    { behaviour: ['both', 'behaviour'].includes(truth), cost: ['both', 'cost'].includes(truth) },
    variant,
  );
  for (const seed of seeds)
    for (const cohort of ['paired', 'search'])
      for (let repeat = 0; repeat < 2; repeat++)
        for (const detector of detectors) {
          const result = await detect({ ...s, adapter: 'candidate' }, detector, seed, cohort);
          const detected =
            !result.unresolved &&
            result.confirmed &&
            (truth === 'both'
              ? result.behaviour || result.cost
              : truth === 'behaviour'
                ? result.behaviour
                : truth === 'cost'
                  ? result.cost
                  : false);
          records.push({ family, variant, truth, cohort, repeat, ...result, detected });
        }
}
const dir = quick ? '.tmp/evaluation' : 'evaluation/results';
mkdirSync(dir, { recursive: true });
const meta = {
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  seeds,
  searchBudget,
  shrinkBudget,
  confirmationBudget: 4,
};
writeFileSync(
  dir + '/records.json',
  '{\n"meta":' +
    JSON.stringify(meta) +
    ',\n"records":[\n' +
    records.map((r) => JSON.stringify(r)).join(',\n') +
    '\n]}' +
    '\n',
);
const saved = JSON.parse(readFileSync(dir + '/records.json', 'utf8'));
assert.deepEqual(saved.records, records);
const table = detectors.map((d) => {
  const rows = saved.records.filter((r) => r.detector === d),
    bad = rows.filter((r) => r.truth !== 'valid'),
    ok = rows.filter((r) => r.truth === 'valid');
  return [
    d,
    bad.filter((r) => r.detected).length + '/' + bad.length,
    bad.filter((r) => !r.detected).length,
    ok.filter((r) => r.confirmed).length + '/' + ok.length,
    rows.filter((r) => r.unresolved).length,
    ...['search', 'shrink', 'confirm'].map((k) => rows.reduce((a, r) => a + r.counts[k], 0)),
    rows.reduce((a, r) => a + r.ms, 0).toFixed(1),
  ].join(' | ');
});
const breakdown = detectors.flatMap((d) =>
  ['paired', 'search'].map((cohort) => {
    const rows = records.filter(
      (r) => r.detector === d && r.cohort === cohort && r.repeat === 0 && r.truth !== 'valid',
    );
    const hits = rows.filter((r) => r.detected);
    return [
      d,
      cohort,
      ...['registration', 'inventory', 'tenant'].map(
        (f) => hits.filter((r) => r.family === f).length + '/' + rows.filter((r) => r.family === f).length,
      ),
      hits.filter((r) => r.behaviour).length,
      hits.filter((r) => r.cost).length,
      hits.reduce((a, r) => a + r.original, 0),
      hits.reduce((a, r) => a + r.reduced, 0),
    ].join(' | ');
  }),
);
const confirmations = detectors.map((d) => {
  const rows = records.filter((r) => r.detector === d);
  return [
    d,
    ...['behaviour', 'cost', 'both'].map((property) => {
      const group = rows.filter((r) => r.truth === property);
      return group.filter((r) => r.detected).length + '/' + group.length;
    }),
    2 * rows.filter((r) => r.confirmed).length,
  ].join(' | ');
});
const summary =
  '# Internal synthetic evaluation\n\nOne record per variant, seed, cohort, repetition and detector. Times include local bookkeeping and warmup.\n\nDetector | Detected / faulty runs | Misses | False alarms / valid runs | Unresolved | Search worlds | Shrink worlds | Confirmation worlds | Total ms\n---|---:|---:|---:|---:|---:|---:|---:|---:\n' +
  table.join('\n') +
  '\n\nFirst repetition only. Witness columns sum occurrence counts across confirmed detections.\n\nDetector | Cohort | Registration | Inventory | Tenant | Behaviour | Cost | Original slots | Final slots\n---|---|---:|---:|---:|---:|---:|---:|---:\n' +
  breakdown.join('\n') +
  '\n\nAll repetitions. A confirmed case matched on both fresh confirmation runs. Counts below exclude internal reducer replays.\n\nDetector | Behaviour-only faults | Cost-only faults | Combined faults | Matched confirmation runs on confirmed cases\n---|---:|---:|---:|---:\n' +
  confirmations.join('\n') +
  '\n';
writeFileSync(dir + '/SUMMARY.md', summary);
console.log(summary);
assert.equal(records.length, (quick ? 4 : 18) * seeds.length * detectors.length * 2 * 2);
assert(records.every((r) => !r.unresolved));
assert(records.filter((r) => r.truth === 'valid').every((r) => !r.confirmed));

const stableRecords = new Map();
for (const { ms, repeat, ...r } of records) {
  const k = JSON.stringify([r.detector, r.variant, r.cohort, r.seed]);
  if (repeat === 0) stableRecords.set(k, r);
  else assert.deepEqual(r, stableRecords.get(k), 'Non-timing fields must reproduce');
}
assert(
  records
    .filter((r) => r.cohort === 'paired' && r.variant === 'position' && r.detector === 'RepoPilot')
    .every((r) => r.detected),
);
