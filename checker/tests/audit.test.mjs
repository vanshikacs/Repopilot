import test from 'node:test';
import assert from 'node:assert/strict';
import {
  observe,
  investigate,
  example,
  plan,
  report,
  check,
  importReport,
  outcome,
  missing,
  encodeReport,
  parseReplay,
  reproduction,
  replay,
  conference,
} from '../dist/index.js';

function racks() {
  const keys = ['left', 'right', 'cold'];
  return {
    id: 'rack',
    version: '2',
    revision: '3',
    adapter: 'thermometer',
    oracleVersion: '4',
    independent: true,
    fixedContext: true,
    stable: true,
    unordered: true,
    duplicates: true,
    instrumentation: 'complete',
    rows: keys.map((key, i) => ({ key, data: i })),
    target: 'cold',
    replacement: -4,
    missingKeys: ['unplugged'],
    oracle: (k, rows) => {
      const r = rows.find((r) => r.key === k);
      return r ? outcome(r.data) : missing;
    },
    create: (read) => async (keys) => {
      const rows = await read(keys);
      return keys.map((k) => {
        const r = rows.find((r) => r.key === k);
        return r ? outcome(r.data) : missing;
      });
    },
  };
}
test('a small default example includes an intervention outside the first two rows', async () => {
  const s = racks(),
    r = await investigate(s, example(s));
  assert.equal(r.overall, 'pass');
  assert.deepEqual(r.original.expectedChanges, [2]);
});
test('fixed request permutations retain occurrence identity', () => {
  const s = racks(),
    cases = plan(s, 9, 0);
  const original = cases.find((c) => c.slots.length === 3);
  const reversed = cases.find((c) => c.slots.map((x) => x.key).join() === 'cold,right,left');
  assert.deepEqual(reversed.slots, [...original.slots].reverse());
});
test('invalid runtime null policy cannot equate a missing result with null', async () => {
  const s = racks();
  s.nullPolicy = 'typo';
  s.oracle = () => missing;
  s.create = () => async (keys) => keys.map(() => outcome(null));
  await assert.rejects(observe(s, { ...example(s), paired: false }));
});
test('an incorrect non-JSON object cannot pass as an empty projected record', async () => {
  const s = racks();
  s.oracle = () => outcome({});
  s.create = () => async (keys) => keys.map(() => outcome(/unsupported/));
  await assert.rejects(observe(s, { ...example(s), paired: false }));
});
test('loading all records in the candidate factory cannot conceal backend work', async () => {
  const s = racks(),
    real = s.create;
  s.create = (read) => {
    const preload = read(s.rows.map((r) => r.key));
    return async (keys) => {
      await preload;
      return real(read)(keys);
    };
  };
  const r = await observe(s, example(s, 3));
  assert.equal(r.cost, 'inconclusive');
  assert.equal(r.worlds[0].reads.length, 1);
  assert.equal(r.worlds[0].setupReads, 1);
});
test('a report cannot label a run with a different implementation revision', async () => {
  const s = racks(),
    r = await investigate(s, example(s, 3));
  await assert.rejects(report({ ...s, revision: '4' }, r, 1), /identity|incompatible/i);
});
test('pseudonymous export removes application-provided occurrence identifiers', async () => {
  const s = racks(),
    c = example(s, 3);
  c.slots[0].id = 987654321;
  const json = encodeReport(await report(s, await investigate(s, c), 1));
  assert(!json.includes('987654321'));
  assert.equal(importReport(json).summary, 'pass');
});
test('an ordinary failing loader cannot mask a reproducible backend cost overrun', async () => {
  const s = racks();
  s.create = (read) => async (keys) => {
    await read(keys);
    await read(keys);
    throw Error('offline');
  };
  const r = await check(s, { cases: [example(s, 3)] });
  assert.equal(r.overall, 'fail');
  assert.equal(r.details[0].behaviour, 'error');
  assert.equal(r.details[0].cost, 'fail');
});
test('a second-world failure preserves a reproducible first-world discrepancy', async () => {
  const s = racks();
  s.create = (read) => async (keys) => {
    const rows = await read(keys);
    if (rows.some((r) => r.data === -4)) throw Error('unavailable');
    return keys.map(() => outcome('incorrect'));
  };
  const r = await check(s, { cases: [example(s, 3)] });
  assert.equal(r.overall, 'fail');
  assert.equal(r.details[0].behaviour, 'fail');
});

test('mutation of caller data during execution cannot change an unrelated record', async () => {
  const s = racks(),
    old = s.create;
  s.create = (read) => {
    s.rows[0].data = 99;
    return old(read);
  };
  const r = await observe(s, example(s, 3));
  assert.deepEqual(r.expectedChanges, [2]);
  assert.equal(r.overall, 'pass');
});
test('an incompatible comparison ancestor is rejected on import', async () => {
  const s = racks(),
    doc = await report(s, await investigate(s, example(s, 3)), 17);
  doc.comparedFrom = { ...doc.identity, contract: '0'.repeat(64) };
  assert.throws(() => importReport(encodeReport(doc)), /ancestry/);
});
test('previous cold-window policy remains viewable and cannot replay as current', async () => {
  const s = conference('positional'),
    c = example(s);
  const payload = await reproduction(s, c, 1);
  payload.identity.contract = 'f8d3bf74b4d12a1d890ed02590be267e5fc725b501e790918a9f6ba4cfb2e060';
  await assert.rejects(replay(s, payload), /Incompatible contract/);
  const doc = await report(s, await investigate(s, c), 1, 'synthetic');
  doc.identity = payload.identity;
  doc.environment.engine = '0.1.0';
  for (const w of doc.trace.worlds) delete w.setupReads;
  assert.equal(importReport(encodeReport(doc)).summary, 'fail');
});
test('an interrupted cost violation must recur to earn a failure', async () => {
  const s = racks(),
    old = s.create;
  let once = true;
  s.create = (read) => async (keys) => {
    if (once) {
      once = false;
      await read(keys);
      await read(keys);
      throw Error('offline');
    }
    return old(read)(keys);
  };
  const r = await check(s, { cases: [example(s, 3)] });
  assert.equal(r.overall, 'error');
  assert.equal(r.partialFailure, undefined);
});

test('a supported JSON record field survives projection and comparison', async () => {
  const s = racks();
  s.oracle = () => outcome({});
  s.create = () => async (keys) =>
    keys.map(() => outcome(Object.fromEntries([['__proto__', 'temperature']])));
  const r = await observe(s, { ...example(s), paired: false });
  assert.equal(r.behaviour, 'fail');
  assert.deepEqual(Object.keys(r.worlds[0].actual[0].value), ['__proto__']);
});
test('synchronous work returning after the plan deadline cannot pass', async () => {
  const s = racks(),
    create = s.create;
  s.create = (read) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 35);
    return create(read);
  };
  const r = await check(s, { cases: [example(s, 3)], maxMs: 25 });
  assert.equal(r.overall, 'inconclusive');
  assert.equal(r.coverage.interrupted, 1);
  assert.equal(r.coverage.completed, 0);
});

test('incomplete replay metadata identifies the missing field without disclosing values', async () => {
  const s = racks(),
    p = await reproduction(s, example(s), 1);
  for (const field of ['identity', 'input', 'seed']) {
    const bad = { ...p };
    delete bad[field];
    assert.throws(() => parseReplay(JSON.stringify(bad)), new RegExp('Incompatible replay ' + field));
  }
});
