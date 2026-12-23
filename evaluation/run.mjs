import assert from 'node:assert/strict';
import { isDeepStrictEqual as equal } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import DataLoader from 'dataloader';
import fc from 'fast-check';
import { observe, investigate, KeyError, shuffle, plan } from '../checker/dist/index.js';
import { manifest, suiteFor } from './corpus.mjs';

const quick = process.argv.includes('--quick');
const seeds = quick ? [773] : [773, 1847, 4909],
  searchBudget = 24,
  shrinkBudget = 32;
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
function fixed(s) {
  const keys = s.rows.map((r) => r.key);
  const request = [...keys, ...s.missingKeys];
  return {
    slots: request.map((key, id) => ({ id, key })),
    delivery: shuffle(keys, 19),
    limit: null,
    cache: true,
    paired: true,
  };
}
// Independent execution and verdict path for the three baselines.
async function baseline(s, c) {
  const states = [];
  for (const after of c.paired ? [false, true] : [false]) {
    const rows = structuredClone(s.rows);
    if (after) rows.find((r) => r.key === s.target).data = structuredClone(s.replacement);
    let calls = 0;
    const batch = s.create(async (keys) => {
      calls++;
      return structuredClone(
        c.delivery.filter((k) => keys.includes(k)).map((k) => rows.find((r) => r.key === k)),
      );
    });
    const loader = new DataLoader(batch, { cache: c.cache, maxBatchSize: c.limit ?? Infinity });
    const actual = (await loader.loadMany(c.slots.map((x) => x.key))).map((v) => {
      if (v instanceof KeyError) return { kind: 'error', code: v.code };
      if (v instanceof Error) throw v;
      return v;
    });
    const expected = c.slots.map((x) => s.oracle(x.key, structuredClone(rows)));
    const n = c.cache ? new Set(c.slots.map((x) => x.key)).size : c.slots.length;
    states.push({ actual, expected, badCost: calls > (n ? Math.ceil(n / (c.limit ?? n)) : 0) });
  }
  let behaviour = states.some((x) => !equal(x.actual, x.expected));
  if (c.paired) {
    const changes = (kind) =>
      c.slots.filter((_, i) => !equal(states[0][kind][i], states[1][kind][i])).map((x) => x.id);
    behaviour ||= !equal(changes('expected'), changes('actual'));
  }
  return { behaviour, cost: states.some((x) => x.badCost) };
}
function arbitrary(s) {
  const base = fixed(s),
    keys = base.slots.map((x) => x.key);
  return fc
    .record({
      request: fc.array(fc.constantFrom(...keys), { minLength: 1, maxLength: 7 }),
      delivery: fc.shuffledSubarray(base.delivery, {
        minLength: base.delivery.length,
        maxLength: base.delivery.length,
      }),
      cache: fc.boolean(),
      limit: fc.constantFrom(null, 1, 2, 3),
    })
    .map(({ request, ...rest }) => ({
      ...rest,
      slots: request.map((key, id) => ({ key, id })),
      paired: request.includes(s.target),
    }));
}
async function detect(s, name, seed, cohort) {
  let phase = 'search',
    hit,
    first,
    confirmed = false,
    shrunk,
    unresolved = false;
  const counts = { search: 0, shrink: 0, confirm: 0 },
    start = performance.now();
  const counted = {
    ...s,
    create: (read) => {
      counts[phase]++;
      return s.create(read);
    },
  };
  const base = fixed(s),
    arb = arbitrary(s);
  const specialized = !['ordinary examples', 'handwritten', 'fast-check'].includes(name);
  async function run(c) {
    if (name === 'without intervention') c = { ...c, paired: false };
    if (name === 'without row disorder') c = { ...c, delivery: s.rows.map((r) => r.key) };
    if (!specialized) return baseline(counted, c);
    const o = await observe(counted, c);
    return { behaviour: o.behaviour === 'fail', cost: name !== 'without cost' && o.cost === 'fail' };
  }
  async function trial(c) {
    const v = await run(c);
    if (!v.cost && !v.behaviour) return true;
    if (!first) first = c;
    hit = { c, v };
    return false;
  }
  try {
    if (name === 'fast-check') {
      const prop = fc.asyncProperty(arb, async (c) => {
        phase = first ? 'shrink' : 'search';
        if (counts[phase] + (c.paired ? 2 : 1) > (phase === 'search' ? searchBudget : shrinkBudget))
          return true;
        return trial(c);
      });
      await fc.check(prop, { seed, numRuns: searchBudget, examples: cohort === 'paired' ? [[base]] : [] });
    } else {
      const pool =
        specialized && cohort === 'search'
          ? plan(s, seed, searchBudget)
          : fc.sample(arb, { seed, numRuns: searchBudget });
      for (let i = 0; i < searchBudget; i++) {
        let c = i === 0 && cohort === 'paired' ? base : pool[i];
        if (name === 'ordinary examples')
          c =
            i % 6 === 0
              ? { ...base, slots: base.slots.slice(0, 2), delivery: s.rows.map((r) => r.key), paired: false }
              : { ...base, slots: [base.slots[(i - 1) % base.slots.length]], paired: false };
        if (name === 'handwritten' && (i > 0 || cohort === 'search'))
          c = {
            ...base,
            delivery: i % 2 ? base.delivery : s.rows.map((r) => r.key).reverse(),
            cache: i % 2 === 0,
            limit: i % 3 === 0 ? 2 : null,
          };
        if (counts.search + (c.paired ? 2 : 1) > searchBudget) break;
        if (!(await trial(c))) break;
      }
    }
    if (hit) {
      phase = 'confirm';
      confirmed = equal(await run(hit.c), hit.v) && equal(await run(hit.c), hit.v);
      shrunk = hit.c.slots.length;
      if (name === 'RepoPilot') {
        phase = 'shrink';
        // Each deletion uses at most two worlds; reserve eight for original and fresh replays.
        const r = await investigate(counted, hit.c, Math.floor((shrinkBudget - 8) / 2));
        confirmed &&= r.stable;
        shrunk = r.reduced.input.slots.length;
      }
    }
  } catch {
    unresolved = true;
  }
  assert(counts.search <= searchBudget && counts.shrink <= shrinkBudget && counts.confirm <= 4);
  return {
    detector: name,
    seed,
    counts,
    confirmed,
    unresolved,
    behaviour: !!hit?.v.behaviour,
    cost: !!hit?.v.cost,
    original: first?.slots.length ?? null,
    reduced: shrunk ?? null,
    ms: Number((performance.now() - start).toFixed(3)),
  };
}
for (const [family, variant, truth, rationale] of manifest) {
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
const summary =
  '# Internal synthetic evaluation\n\nOne record per variant, seed, cohort, repetition and detector. Times include local bookkeeping and warmup.\n\nDetector | Detected / faulty runs | Misses | False alarms / valid runs | Unresolved | Search worlds | Shrink worlds | Confirmation worlds | Total ms\n---|---:|---:|---:|---:|---:|---:|---:|---:\n' +
  table.join('\n') +
  '\n\nFirst repetition only. Witness columns sum occurrence counts across confirmed detections.\n\nDetector | Cohort | Registration | Inventory | Tenant | Behaviour | Cost | Original slots | Final slots\n---|---|---:|---:|---:|---:|---:|---:|---:\n' +
  breakdown.join('\n') +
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
