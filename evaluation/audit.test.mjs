import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import fc from 'fast-check';
import { arbitrary } from './arbitrary.mjs';
import { fixed, detect } from './detectors.mjs';
import { suiteFor } from './corpus.mjs';

test('fast-check can shrink the externally supplied paired example', async () => {
  const s = suiteFor('registration', 'map'),
    c = fixed(s);
  const run = await fc.check(
    fc.property(arbitrary(s), (x) => x.slots.length < 2),
    { seed: 773, numRuns: 1, examples: [[c]] },
  );
  assert(run.failed);
  assert(run.numShrinks > 0);
  assert.equal(run.counterexample[0].slots.length, 2);
});
test('a candidate exception in a fast-check property is unresolved', async () => {
  const s = suiteFor('registration', 'map');
  s.create = () => async () => {
    throw Error('infrastructure unavailable');
  };
  const r = await detect(s, 'fast-check', 773, 'paired');
  assert(r.unresolved);
  assert(!r.confirmed);
});
test('reconciliation independently checks the schedule and secondary table', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repopilot-audit-')),
    dest = join(dir, 'evaluation', 'results');
  mkdirSync(dest, { recursive: true });
  const raw = readFileSync('evaluation/results/records.json', 'utf8');
  const summary = readFileSync('evaluation/results/SUMMARY.md', 'utf8');
  const audit = resolve('evaluation/audit.mjs'),
    file = join(dest, 'records.json'),
    table = join(dest, 'SUMMARY.md');
  try {
    writeFileSync(file, raw);
    writeFileSync(table, summary);
    execFileSync(process.execPath, [audit], { cwd: dir });
    writeFileSync(
      table,
      summary.replace(/(fast-check \| paired \|[^\n]+\| )\d+/, (_, prefix) => prefix + '99999'),
    );
    assert.notEqual(spawnSync(process.execPath, [audit], { cwd: dir }).status, 0);
    writeFileSync(table, summary);
    const data = JSON.parse(raw);
    data.records[0].seed = -1;
    writeFileSync(file, JSON.stringify(data));
    assert.notEqual(spawnSync(process.execPath, [audit], { cwd: dir }).status, 0);
  } finally {
    unlinkSync(file);
    unlinkSync(table);
    rmdirSync(dest);
    rmdirSync(join(dir, 'evaluation'));
    rmdirSync(dir);
  }
});

test('paired mixed detectors execute the same complete search prefix', async () => {
  const traces = [];
  for (const detector of ['handwritten', 'fast-check', 'RepoPilot']) {
    const s = suiteFor('registration', 'map'),
      create = s.create,
      trace = [];
    s.create = (read) => {
      const calls = [];
      trace.push(calls);
      const batch = create(read);
      return (keys) => {
        calls.push([...keys]);
        return batch(keys);
      };
    };
    const r = await detect(s, detector, 773, 'paired');
    assert(!r.confirmed && !r.unresolved);
    assert(trace.length > 2);
    traces.push(trace);
  }
  assert.deepEqual(traces[0], traces[1]);
  assert.deepEqual(traces[0], traces[2]);
});

test('different observed answers on each confirmation cannot count as a reproducible detection', async () => {
  for (const detector of ['handwritten', 'fast-check', 'RepoPilot']) {
    const s = suiteFor('registration', 'map');
    let calls = 0;
    s.create = (read) => async (keys) => {
      await read(keys);
      const wrong = 'changing-' + ++calls;
      return keys.map((key) => ({ kind: 'value', value: wrong, key }));
    };
    const result = await detect(s, detector, 773, 'paired');
    assert.equal(result.confirmed, false, detector);
    assert.equal(result.unresolved, true, detector);
  }
});
