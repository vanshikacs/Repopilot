import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { manifest } from './corpus.mjs';
const dir = process.argv.includes('--quick') ? '.tmp/evaluation' : 'evaluation/results';
const { meta, records } = JSON.parse(readFileSync(dir + '/records.json', 'utf8'));
const summary = readFileSync(dir + '/SUMMARY.md', 'utf8');
const identities = new Set();
const byDetector = new Map();
for (const r of records) {
  const id = JSON.stringify([r.family, r.variant, r.seed, r.detector, r.cohort, r.repeat]);
  assert(!identities.has(id));
  identities.add(id);
  const variant = manifest.find(([f, v]) => f === r.family && v === r.variant);
  assert(variant);
  const truth = variant[2];
  assert.equal(r.truth, truth);
  assert.equal(
    r.detected,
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
assert.equal(byDetector.size, 7);
console.log(
  'Reconciled ' + records.length + ' unique detector records, labels, budgets, timings and summary totals.',
);
