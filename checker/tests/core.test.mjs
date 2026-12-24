import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conference,
  example,
  investigate,
  observe,
  outcome,
  missing,
  KeyError,
  check,
  plan,
  report,
  importReport,
  reproduction,
  replay,
  assertChecked,
} from '../dist/index.js';
for (const [adapter, status, values, calls] of [
  ['positional', 'fail', ['paid', 'pending'], 1],
  ['separate', 'fail', ['pending', 'paid'], 2],
  ['keyed', 'pass', ['pending', 'paid'], 1],
])
  test(adapter + ' on two worlds', async () => {
    const s = conference(adapter),
      r = await investigate(s, example(s));
    assert.equal(r.overall, status);
    const [before, after] = r.original.worlds;
    assert.deepEqual(before.actual, before.expected);
    assert.deepEqual(
      after.actual.map((o) => o.value),
      values,
    );
    assert.deepEqual(
      after.actual.map((o) => o.key),
      [101, 102],
    );
    assert.equal(after.actual.filter((o) => o.value === 'paid').length, 1);
    assert.deepEqual([before.reads.length, after.reads.length], [calls, calls]);
    assert.equal(after.allowance, 1);
  });
test('same fingerprint survives removal, replay and genuine implementation comparison', async () => {
  const s = conference('positional', [1, '1', -5, 'Z'], 'refunded'),
    r = await investigate(s, example(s, 4));
  assert.deepEqual(
    r.reduced.input.slots.map((x) => x.key),
    [1, '1'],
  );
  assert.deepEqual(r.reduced.actualChanges, [0]);
  assert.deepEqual(r.reduced.expectedChanges, [1]);
  assert.equal(r.reduced.worlds[1].actual[0].value, 'refunded');
  assert.equal(r.replays.length, 3);
  assert(r.stable);
  assert(r.history.some((x) => !x.accepted));
  assertChecked(await investigate(s, example(s, 4, true)));
  const p = await reproduction(s, r.reduced.input, 4);
  assert.deepEqual((await replay(s, p)).original, r.reduced);
  for (const adapter of ['keyed', 'separate']) {
    const fixed = conference(adapter, [1, '1', -5, 'Z'], 'refunded');
    await assert.rejects(replay(fixed, p), /adapter/);
    assert.equal((await replay(fixed, p, true)).overall, adapter === 'keyed' ? 'pass' : 'fail');
  }
  await assert.rejects(replay({ ...s, oracleVersion: '2' }, p, true), /contract/);
  await assert.rejects(replay({ ...s, replacement: 'void' }, p, true), /fixture/);
  await assert.rejects(replay({ ...s, revision: '' }, p), (error) =>
    error.issues?.some((issue) => issue.path[0] === 'revision' && issue.code === 'too_small'),
  );
  await assert.rejects(replay(s, { ...p, format: 'unknown' }));
  const imported = await report(s, r, 1, 'synthetic');
  assert.deepEqual(importReport(JSON.stringify(imported)), imported);
  assert.throws(() => importReport(JSON.stringify({ ...imported, summary: 'pass' })));
  assert.throws(() => importReport(JSON.stringify({ ...imported, stack: 'SECRET' })));
});
test('finite dispatch and cache, independent read budget', async () => {
  const s = conference('keyed');
  for (const cache of [true, false]) {
    const c = plan(s).find((c) => c.slots.length === 3 && c.slots[2].key === 101 && c.cache === cache);
    const { worlds } = await observe(s, c);
    for (const w of worlds) {
      assert.deepEqual(w.dispatches, cache ? [[101, 102]] : [[101, 102], [101]]);
      assert.equal(w.actual.length, 3);
      assert.equal(w.allowance, cache ? 1 : 2);
    }
  }
  assertChecked(await check(s));
  assert.deepEqual(plan(s, 987), plan(s, 987));
  const empty = await observe(s, plan(s)[0]);
  assert.equal(empty.worlds[0].reads.length, 0);
  const extra = {
    ...s,
    create: (read) => async (keys) => {
      await read(keys);
      return s.create(read)(keys);
    },
  };
  const r = await observe(extra, example(s));
  assert.equal(r.behaviour, 'pass');
  assert.equal(r.cost, 'fail');
  assert.equal(r.worlds[0].dispatches.length, 1);
  assert.equal((await observe({ ...s, instrumentation: 'partial' }, example(s))).cost, 'inconclusive');
});
test('valid null, absence and explicit per-slot rejection are different', async () => {
  const s = conference('keyed');
  s.missingKeys = ['absent'];
  const project = (k) =>
    k === 'absent' ? missing : k === 103 ? { kind: 'error', code: 'DENIED' } : outcome(null, k);
  s.oracle = project;
  s.create = (read) => async (keys) => {
    await read(keys);
    return keys.map((k) => (k === 103 ? new KeyError('DENIED') : project(k)));
  };
  const c = { ...example(s, 4), paired: false };
  c.slots.push({ id: 4, key: 'absent' });
  assertChecked(await observe(s, c));
  for (const batch of [
    async () => {
      throw new KeyError('DENIED');
    },
    async () => [],
    async () => [undefined],
  ]) {
    await assert.rejects(observe({ ...s, create: () => batch }, c));
  }
});
test('no silent success on invalid, interrupted, or unstable evidence', async () => {
  const s = conference('positional'),
    c = example(s);
  assert.equal((await check(s, { cases: [] })).overall, 'inconclusive');
  await assert.rejects(observe({ ...s, independent: false }, c));
  await assert.rejects(observe({ ...s, rows: [s.rows[0], s.rows[0]] }, c));
  await assert.rejects(observe(s, { ...c, limit: 0 }));
  await assert.rejects(observe(s, c, AbortSignal.abort()));
  assert.equal((await observe({ ...s, replacement: 'pending' }, c)).behaviour, 'invalid');
  assert.equal(
    (
      await check({
        ...s,
        oracle: () => {
          throw Error();
        },
      })
    ).overall,
    'error',
  );
  let i = 0;
  const unstable = { ...s, create: (read) => (++i <= 2 ? s : conference('keyed')).create(read) };
  assert.equal((await investigate(unstable, c)).overall, 'inconclusive');
});
