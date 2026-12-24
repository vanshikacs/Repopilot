import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { manifest } from './corpus.mjs';
const dir = process.argv.includes('--quick') ? '.tmp/evaluation' : 'evaluation/results';
const { meta, records } = JSON.parse(readFileSync(dir + '/records.json', 'utf8'));
const summary = readFileSync(dir + '/SUMMARY.md', 'utf8');
const identities = new Set();
const byDetector = new Map();
const repeats = new Map();
for (const r of records) {
  const id = JSON.stringify([r.family, r.variant, r.seed, r.detector, r.cohort, r.repeat]);
  assert(!identities.has(id));
  identities.add(id);
  const { repeat, ms, ...stable } = r;
  assert(Number.isFinite(ms) && ms >= 0);
  const pair = JSON.stringify([r.family, r.variant, r.seed, r.detector, r.cohort]);
  if (repeats.has(pair))
    assert.deepEqual(repeats.get(pair), stable, 'Non-timing measurement changed between repetitions');
  else repeats.set(pair, stable);
  const variant = manifest.find(([f, v]) => f === r.family && v === r.variant);
  assert(variant);
  const truth = variant[2];
  assert.equal(r.truth, truth);
  assert.equal(
    r.detected,
    !r.unresolved &&
      r.confirmed &&
      ((r.behaviour && ['behaviour', 'both'].includes(truth)) ||
        (r.cost && ['cost', 'both'].includes(truth))),
  );
  for (const [phase, budget] of Object.entries({
    search: meta.searchBudget,
    shrink: meta.shrinkBudget,
    confirm: meta.confirmationBudget,
  })) {
    assert(Number.isSafeInteger(r.counts[phase]) && r.counts[phase] >= 0 && r.counts[phase] <= budget);
  }
  if (!byDetector.has(r.detector)) byDetector.set(r.detector, []);
  byDetector.get(r.detector).push(r);
}
for (const [detector, rows] of byDetector) {
  const line = summary.split('\n').find((l) => l.startsWith(detector + ' | '));
  assert(line);
  const fields = line.split(' | ').slice(1);
  const faulty = rows.filter((r) => r.truth !== 'valid'),
    good = rows.filter((r) => r.truth === 'valid');
  const detected = faulty.filter((r) => r.detected).length;
  assert.deepEqual(fields.slice(0, 4), [
    detected + '/' + faulty.length,
    String(faulty.length - detected),
    good.filter((r) => r.confirmed).length + '/' + good.length,
    String(rows.filter((r) => r.unresolved).length),
  ]);
  for (const [i, k] of ['search', 'shrink', 'confirm'].entries())
    assert.equal(
      Number(fields[4 + i]),
      rows.reduce((n, r) => n + r.counts[k], 0),
    );
  assert.equal(fields[7], rows.reduce((n, r) => n + r.ms, 0).toFixed(1));
}
const detectors = [
  'ordinary examples',
  'handwritten',
  'fast-check',
  'RepoPilot',
  'without intervention',
  'without row disorder',
  'without cost',
];
const quick = process.argv.includes('--quick');
const seeds = quick ? [773] : [773, 1847, 4909];
assert.deepEqual(meta.seeds, seeds);
assert.deepEqual([meta.searchBudget, meta.shrinkBudget, meta.confirmationBudget], [24, 32, 4]);
const variants = quick
  ? manifest.filter(([, v]) => ['position', 'map', 'backfill', 'scoped-scan'].includes(v))
  : manifest;
assert.equal(records.length, variants.length * seeds.length * 2 * 2 * detectors.length);
for (const [family, variant] of variants)
  for (const detector of detectors)
    for (const seed of seeds)
      for (const cohort of ['paired', 'search'])
        for (const repeat of [0, 1]) {
          assert(
            identities.has(JSON.stringify([family, variant, seed, detector, cohort, repeat])),
            'Missing scheduled run',
          );
        }
for (const detector of detectors)
  for (const cohort of ['paired', 'search']) {
    const bad = records.filter(
      (r) => r.detector === detector && r.cohort === cohort && r.repeat === 0 && r.truth !== 'valid',
    );
    const hits = bad.filter((r) => r.detected);
    const values = [
      detector,
      cohort,
      ...['registration', 'inventory', 'tenant'].map(
        (f) => hits.filter((r) => r.family === f).length + '/' + bad.filter((r) => r.family === f).length,
      ),
      hits.filter((r) => r.behaviour).length,
      hits.filter((r) => r.cost).length,
      hits.reduce((n, r) => n + r.original, 0),
      hits.reduce((n, r) => n + r.reduced, 0),
    ];
    assert(summary.split(/\r?\n/).includes(values.join(' | ')), 'Witness or family totals disagree');
  }
for (const [name, rows] of byDetector) {
  const counts = ['behaviour', 'cost', 'both'].map((kind) => {
    const group = rows.filter((r) => r.truth === kind);
    return group.filter((r) => r.detected).length + '/' + group.length;
  });
  const matched = rows
    .filter((r) => r.confirmed)
    .reduce((total, r) => {
      assert([2, 4].includes(r.counts.confirm));
      return total + 2;
    }, 0);
  assert(
    summary.split(/\r?\n/).includes([name, ...counts, matched].join(' | ')),
    'Fault-category or confirmation totals disagree',
  );
}
console.log(
  'Reconciled ' + records.length + ' unique detector records, labels, budgets, timings and summary totals.',
);
