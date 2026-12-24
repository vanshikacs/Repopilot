import assert from 'node:assert/strict';
import { isDeepStrictEqual as equal } from 'node:util';
import DataLoader from 'dataloader';
import fc from 'fast-check';
import { arbitrary } from './arbitrary.mjs';
import { observe, investigate, KeyError, shuffle, plan } from '../checker/dist/index.js';
export const searchBudget = 24,
  shrinkBudget = 32;
export function fixed(s) {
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
export async function baseline(s, c, evidence) {
  const states = [];
  for (const after of c.paired ? [false, true] : [false]) {
    const rows = structuredClone(s.rows);
    if (after) rows.find((r) => r.key === s.target).data = structuredClone(s.replacement);
    const reads = [];
    const batch = s.create(async (keys) => {
      reads.push([...keys]);
      return structuredClone(
        c.delivery.filter((k) => keys.includes(k)).map((k) => rows.find((r) => r.key === k)),
      );
    });
    if (reads.length) throw Error('Unsupported preloaded evaluation window');
    const loader = new DataLoader(batch, { cache: c.cache, maxBatchSize: c.limit ?? Infinity });
    const actual = (await loader.loadMany(c.slots.map((x) => x.key))).map((v) => {
      if (v instanceof KeyError) return { kind: 'error', code: v.code };
      if (v instanceof Error) throw v;
      return v;
    });
    const expected = c.slots.map((x) => s.oracle(x.key, structuredClone(rows)));
    const n = c.cache ? new Set(c.slots.map((x) => x.key)).size : c.slots.length;
    states.push({ actual, expected, badCost: reads.length > (n ? Math.ceil(n / (c.limit ?? n)) : 0) });
    evidence?.push({ actual, expected, reads });
  }
  let behaviour = states.some((x) => !equal(x.actual, x.expected));
  if (c.paired) {
    const changes = (kind) =>
      c.slots.filter((_, i) => !equal(states[0][kind][i], states[1][kind][i])).map((x) => x.id);
    behaviour ||= !equal(changes('expected'), changes('actual'));
  }
  return { behaviour, cost: states.some((x) => x.badCost) };
}
export async function detect(s, name, seed, cohort) {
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
  const shared =
    cohort === 'paired' && name !== 'ordinary examples'
      ? [base, ...fc.sample(arb, { seed, numRuns: searchBudget - 1 })]
      : undefined;
  const specialized = !['ordinary examples', 'handwritten', 'fast-check'].includes(name);
  async function run(c) {
    if (name === 'without intervention') c = { ...c, paired: false };
    if (name === 'without row disorder') c = { ...c, delivery: s.rows.map((r) => r.key) };
    if (!specialized) {
      const evidence = [];
      return { ...(await baseline(counted, c, evidence)), evidence };
    }
    const o = await observe(counted, c);
    return {
      evidence: o.worlds,
      behaviour: o.behaviour === 'fail',
      cost: name !== 'without cost' && o.cost === 'fail',
    };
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
      let searchExhausted = false;
      const prop = fc.asyncProperty(arb, async (c) => {
        phase = first ? 'shrink' : 'search';
        if (phase === 'search' && searchExhausted) return true;
        if (counts[phase] + (c.paired ? 2 : 1) > (phase === 'search' ? searchBudget : shrinkBudget)) {
          if (phase === 'search') searchExhausted = true;
          return true;
        }
        try {
          return await trial(c);
        } catch (e) {
          unresolved = true;
          throw e;
        }
      });
      const result = await fc.check(prop, {
        seed,
        numRuns: searchBudget,
        examples: shared?.map((c) => [c]) ?? [],
      });
      if (result.failed && (!hit || !equal(hit.c, result.counterexample?.[0]))) unresolved = true;
    } else {
      const pool = specialized && cohort === 'search' ? plan(s, seed, searchBudget) : undefined;
      for (let i = 0; i < searchBudget; i++) {
        let c = shared?.[i] ?? pool?.[i] ?? base;
        if (name === 'ordinary examples')
          c =
            i % 6 === 0
              ? { ...base, slots: base.slots.slice(0, 2), delivery: s.rows.map((r) => r.key), paired: false }
              : { ...base, slots: [base.slots[(i - 1) % base.slots.length]], paired: false };
        if (name === 'handwritten' && cohort === 'search')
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
        confirmed &&= r.stable && r.overall === 'fail' && equal(r.original.worlds, hit.v.evidence);
        shrunk = r.reduced.input.slots.length;
      }
      if (!confirmed) unresolved = true;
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
