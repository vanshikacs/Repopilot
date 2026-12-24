import test from 'node:test';
import assert from 'node:assert/strict';
import DataLoader from 'dataloader';
import {
  check,
  conference,
  example,
  observe,
  investigate,
  report,
  importReport,
  outcome,
  replay,
  reproduction,
  plan,
} from '../dist/index.js';

test('custom loader wraps the actual batch and cannot increase its own allowance', async () => {
  const s = conference('keyed');
  s.createLoader = (batch, opts) => new DataLoader(batch, { ...opts, maxBatchSize: 1 });
  const r = await observe(s, example(s));
  assert.equal(r.behaviour, 'pass');
  assert.equal(r.cost, 'fail');
  assert.deepEqual(r.worlds[0].dispatches, [[101], [102]]);
});
test('observed cache hits and every duplicate target occurrence', async () => {
  const s = conference('keyed'),
    c = example(s);
  c.slots.push({ key: s.target, id: 20 });
  for (const cache of [true, false]) {
    const o = await observe(s, { ...c, cache, limit: 2 });
    assert.equal(o.worlds[0].cacheHits, cache ? 1 : 0);
    assert.deepEqual(o.expectedChanges, [1, 20]);
    assert.deepEqual(o.actualChanges, [1, 20]);
  }
});
test('preserves original when deletion attempts crash or change who is wrong', async () => {
  const s = conference('positional'),
    pos = s.create;
  s.create = (read) => async (keys) => {
    if (keys.length === 2 && keys.includes(104)) throw Error('Unrelated crash');
    if (keys.length === 3) return keys.map((k) => outcome('different', k));
    return pos(read)(keys);
  };
  const r = await investigate(s, example(s, 4));
  assert(r.stable);
  assert.deepEqual(
    r.reduced.input.slots.map((s) => s.key),
    [101, 102],
  );
  assert(r.history.some((x) => !x.accepted));
  const bounded = await investigate(s, example(s, 4), 1);
  assert.equal(bounded.stop, 'attempt limit');
  assert(bounded.stable);
});
test('protected projection, strict schemas and compatibility before execution', async () => {
  const secret = 'SENTINEL_PRIVATE',
    s = conference('positional', [secret + '1', secret + '2'], secret + 'paid');
  s.id = secret;
  s.adapter = secret;
  s.version = secret;
  s.revision = secret;
  const r = await investigate(s, example(s));
  const doc = await report(s, r, 1);
  const json = JSON.stringify(doc);
  assert(!json.includes(secret));
  assert.equal(importReport(json).summary, 'fail');
  const p = await reproduction(s, r.reduced.input, 1);
  let executions = 0;
  const candidate = {
    ...s,
    revision: 'changed',
    create: () => {
      executions++;
      throw Error(secret);
    },
  };
  await assert.rejects(replay(candidate, p), /revision/);
  assert.equal(executions, 0);
  assert.throws(() => importReport('['.repeat(13) + '0' + ']'.repeat(13)));
  assert.throws(() => importReport(' '.repeat(530000)));
  const bad = structuredClone(doc);
  bad.trace.worlds[0].reads[0].returned = [];
  assert.throws(() => importReport(JSON.stringify(bad)));
});
test('seeded arbitrary identities, deadline and invalid coverage', async () => {
  for (const seed of [721, 896, 30012]) {
    const s = conference('positional', [seed, 'key-' + seed, seed * 17, 'extra-' + seed], 'changed-' + seed);
    const r = await observe(s, example(s));
    assert.equal(r.worlds[1].actual[0].value, s.replacement);
    assert.equal(r.mismatches.length, 2);
    assert.equal((await observe(s, example(s, 2, true))).overall, 'pass');
  }
  const s = conference('keyed'),
    c = example(s);
  const timed = await check({ ...s, create: () => () => new Promise(() => {}) }, { cases: [c], maxMs: 30 });
  assert.equal(timed.overall, 'inconclusive');
  assert(timed.coverage.interrupted > 0);
  const invalid = await check({ ...s, stable: false }, { cases: [c] });
  assert.equal(invalid.coverage.invalid, 1);
  assert.deepEqual(plan(s, 2), plan(s, 2));
});

test('declared null equivalence, ambiguous projections and structural equality', async () => {
  const s = conference('keyed'),
    c = { ...example(s), paired: false };
  s.oracle = () => ({ kind: 'missing' });
  s.create = (read) => async (keys) => {
    await read(keys);
    return keys.map(() => outcome(null));
  };
  for (const [nullPolicy, status] of [
    ['distinct', 'fail'],
    ['null-means-missing', 'pass'],
    ['indistinguishable', 'inconclusive'],
  ]) {
    const candidate = { ...s, nullPolicy },
      r = await investigate(candidate, c);
    assert.equal(r.overall, status);
    const doc = await report(candidate, r, 0);
    assert.equal(importReport(JSON.stringify(doc)).summary, status);
  }
  s.oracle = () => outcome({ stock: 0, tags: ['a', 'b'] });
  s.create = () => async (keys) => keys.map(() => outcome({ tags: ['a', 'b'], stock: 0 }));
  assert.equal((await observe(s, c)).overall, 'pass');
  s.create = () => async (keys) => keys.map(() => outcome({ stock: 0, tags: ['b', 'a'] }));
  assert.equal((await observe(s, c)).behaviour, 'fail');
});
test('batch rejection, shape failure, setup and deadline have safe distinct causes', async () => {
  const s = conference('keyed'),
    c = example(s);
  for (const [stage, create] of [
    [
      'batch',
      () => async () => {
        throw Error('SENTINEL_PRIVATE');
      },
    ],
    ['shape', () => async () => []],
    [
      'setup',
      () => {
        throw Error('SENTINEL_PRIVATE');
      },
    ],
  ]) {
    await assert.rejects(
      observe({ ...s, create }, c),
      (e) => e.stage === stage && !e.message.includes('SENTINEL_PRIVATE'),
    );
  }
});

test('cost omission stays unassessed and an uncontrolled wrapper cannot earn a pass', async () => {
  const s = conference('keyed'),
    c = example(s);
  assert.equal((await observe({ ...s, assessCost: false }, c)).overall, 'unassessed');
  const shortcut = { ...s, createLoader: () => ({ load: async (key) => outcome('pending', key) }) };
  assert.equal((await observe(shortcut, { ...c, paired: false })).overall, 'inconclusive');
});

test('a failed independent case is retained alongside an execution gap', async () => {
  const s = conference('positional'),
    pos = s.create;
  s.create = (read) => async (keys) => {
    if (keys.length === 1) throw Error('Infrastructure');
    return pos(read)(keys);
  };
  const c = example(s),
    result = await check(s, { cases: [{ ...c, slots: c.slots.slice(0, 1), paired: false }, c] });
  assert.equal(result.overall, 'fail');
  assert.equal(result.coverage.interrupted, 1);
  assert.equal(result.coverage.completed, 1);
  assert.equal((await replay(s, result.replay)).overall, 'fail');
});
