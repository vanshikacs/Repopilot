import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { writeFileSync } from 'node:fs';
import DataLoader from 'dataloader';
import fc from 'fast-check';
import { example, investigate } from '@vanshika22/repopilot-check';
import suite, { keys } from './candidacy.mjs';

// Keep the target in every generated request, including during shrinking.
const inputs = fc.record({
  others: fc.shuffledSubarray(keys.filter((key) => key !== 'B')),
  targetFirst: fc.boolean(),
  delivery: fc.shuffledSubarray(keys, { minLength: keys.length, maxLength: keys.length }),
});
function concrete({ others, targetFirst, delivery }) {
  const request = targetFirst ? ['B', ...others] : [...others, 'B'];
  return { slots: request.map((key, id) => ({ key, id })), delivery, paired: true, limit: null, cache: true };
}

// Independent property runner. Only the application adapter and oracle are shared.
async function inspect(s, c) {
  const worlds = [];
  for (const after of [false, true]) {
    const rows = structuredClone(s.rows);
    if (after) rows.find((row) => row.key === s.target).data = s.replacement;
    const reads = [];
    const batch = s.create(async (ids) => {
      reads.push([...ids]);
      return c.delivery.filter((key) => ids.includes(key)).map((key) => rows.find((row) => row.key === key));
    });
    const loader = new DataLoader(batch);
    const actual = await Promise.all(c.slots.map((slot) => loader.load(slot.key)));
    const expected = c.slots.map((slot) => s.oracle(slot.key, rows));
    worlds.push({ expected, actual, reads });
  }
  const behaviour = worlds.every((w) => isDeepStrictEqual(w.actual, w.expected));
  const cost = worlds.every((w) => w.reads.length <= 1);
  return { pass: behaviour && cost, behaviour, cost, worlds };
}

async function fastCheck(s, examples, seed) {
  let searched = 0,
    trials = 0,
    first,
    firstObservation;
  const result = await fc.check(
    fc.asyncProperty(inputs, async (value) => {
      if (first && trials >= 16) return true; // Do not execute over-budget trials.
      if (first) trials++;
      else assert.deepEqual(value, examples[searched++]);
      const input = concrete(value);
      const observation = await inspect(s, input);
      if (!first && !observation.pass) {
        first = input;
        firstObservation = observation;
      }
      return observation.pass;
    }),
    { examples: examples.map((x) => [x]), seed, numRuns: examples.length },
  );
  if (result.errorInstance && !first) throw result.errorInstance;
  if (!result.failed) return { status: 'pass', searched, trials };
  assert(first);
  assert.deepEqual(await inspect(s, first), firstObservation);
  const witness = concrete(result.counterexample[0]);
  const observation = await inspect(s, witness);
  assert.equal(observation.pass, false);
  assert.deepEqual(await inspect(s, witness), observation);
  return { status: 'fail', searched, trials, first, witness, observation, path: result.counterexamplePath };
}

async function repoPilot(s, cases) {
  let searched = 0;
  for (const input of cases) {
    searched++;
    const result = await investigate(s, input, 16);
    if (result.overall === 'pass') continue;
    return {
      status: result.overall,
      searched,
      trials: result.history.length,
      first: input,
      witness: result.reduced.input,
      observation: result.reduced,
      confirmations: result.replays.length,
    };
  }
  return { status: 'pass', searched, trials: 0 };
}

const records = [],
  controls = [];
for (const adapter of ['parent', 'corrected']) {
  const s = suite(adapter);
  for (const delivery of [keys, [...keys].reverse()]) {
    // A direct hand-authored control with caller order A,B,C,D.
    const input = {
      slots: keys.map((key, id) => ({ key, id })),
      delivery,
      paired: true,
      limit: null,
      cache: true,
    };
    controls.push({ adapter, input, result: await inspect(s, input) });
  }
  for (const seed of [773, 1847, 4909]) {
    const examples = fc.sample(inputs, { seed, numRuns: 16 });
    const cases = examples.map(concrete);
    for (const [tool, run] of [
      ['fast-check', () => fastCheck(s, examples, seed)],
      ['RepoPilot', () => repoPilot(s, cases)],
    ]) {
      for (const repeat of [0, 1]) {
        const result = await run();
        if (result.first) assert.deepEqual(result.first, cases[result.searched - 1]);
        if (repeat) assert.deepEqual(result, records.at(-1).result);
        records.push({ adapter, seed, tool, repeat, cases, result });
      }
    }
  }
}
writeFileSync('evidence/results.json', JSON.stringify({ controls, records }, null, 2) + '\n');
const historical = suite('parent');
const reduction = await investigate(historical, example(historical, 4), 16);
assert.equal(reduction.stable, true);
writeFileSync('evidence/reduction.json', JSON.stringify(reduction, null, 2) + '\n');
for (const r of records) {
  assert.equal(r.result.status, r.adapter === 'parent' ? 'fail' : 'pass');
  const other = records.find((x) => x.adapter === r.adapter && x.seed === r.seed && x.tool !== r.tool);
  assert.deepEqual(r.cases, other.cases);
  assert.equal(r.result.searched, other.result.searched);
}
assert.deepEqual(
  controls.map((c) => c.result.pass),
  [true, false, true, true],
);
console.table(
  records
    .filter((r) => !r.repeat)
    .map(({ adapter, seed, tool, result: r }) => ({
      adapter,
      seed,
      tool,
      status: r.status,
      searched: r.searched,
      trials: r.trials,
      original: r.first?.slots.length,
      final: r.witness?.slots.length,
    })),
);
