import { reproduction } from './evidence.js';
import type { Case, Key, Suite, Status } from './model.js';
import { verdict } from './model.js';
import { investigate, validate, ExecutionError } from './engine.js';
export function shuffle<T>(list: readonly T[], seed: number): T[] {
  const items = [...list];
  let state = seed >>> 0;
  for (let i = items.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
export function plan<T>(s: Suite<T>, seed = 1, count = 8): Case[] {
  if (!Number.isInteger(seed) || !Number.isInteger(count) || count < 0 || count > 64)
    throw Error('Invalid generator bounds');
  const keys = s.rows.map((r) => r.key);
  const base = keys.map((key, id) => ({ key, id }));
  const make = (request: Key[], limit: number | null = null, cache = true): Case => ({
    slots: request.map((key, id) => ({ key, id })),
    delivery: [...keys],
    cache,
    limit,
    paired: s.independent && request.includes(s.target),
  });
  const cases = [
    make([]),
    ...keys.map((k) => make([k])),
    make(keys),
    make([...keys].reverse()),
    make([...keys, ...s.missingKeys].slice(0, 64)),
  ];
  const omitted = s.missingKeys.filter((k) => !cases.some((c) => c.slots.some((slot) => slot.key === k)));
  if (omitted.length) cases.push(make(omitted));
  for (const n of [1, 2, 3]) cases.push(make(keys.slice(0, n), 2));
  if (s.duplicates && keys.length >= 2)
    for (const cache of [true, false]) cases.push(make([keys[0], keys[1], keys[0]], 2, cache));
  if (s.unordered) cases.push({ ...make(keys), delivery: [...keys].reverse() });
  for (let i = 0; i < count; i++) {
    const slots = shuffle(base, seed + i).slice(0, 1 + (((seed + i) >>> 0) % Math.max(1, base.length)));
    if (s.duplicates && slots.length && slots.length < 64 && i % 3 === 0)
      slots.push({ id: base.length, key: slots[0].key });
    cases.push({
      ...make([]),
      slots,
      cache: i % 2 === 0,
      limit: [null, 1, 2, 3][i % 4],
      paired: s.independent && slots.some((slot) => slot.key === s.target),
      delivery: s.unordered ? shuffle(keys, seed + i + 17) : keys,
    });
  }
  return cases;
}
export async function check<T>(
  s: Suite<T>,
  options: {
    seed?: number;
    count?: number;
    cases?: Case[];
    fixedCases?: Case[];
    attempts?: number;
    signal?: AbortSignal;
    maxMs?: number;
  } = {},
) {
  const cases = [...(options.fixedCases ?? []), ...(options.cases ?? plan(s, options.seed, options.count))];
  if (cases.length > 150) throw Error('Plan limit');
  const details: { index: number; behaviour: Status; cost: Status; overall: Status; reason?: string }[] = [];
  const coverage = {
    planned: cases.length,
    attempted: 0,
    completed: 0,
    invalid: 0,
    interrupted: 0,
    skipped: 0,
  };
  const maxMs = options.maxMs ?? 10000;
  if (!Number.isSafeInteger(maxMs) || maxMs < 1 || maxMs > 60000) throw Error('Invalid time limit');
  const timeout = AbortSignal.timeout(maxMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let overall: Status = 'pass';
  let failure: Awaited<ReturnType<typeof investigate>> | undefined;
  const reasons: string[] = [];
  const deadline = Date.now() + maxMs;
  let checkedPair = false;
  for (const c of cases) {
    if (Date.now() >= deadline || options.signal?.aborted) {
      reasons.push('Interrupted plan');
      coverage.interrupted++;
      break;
    }
    coverage.attempted++;
    try {
      validate(s, c);
    } catch {
      coverage.invalid++;
      overall = verdict(overall, 'invalid');
      details.push({
        index: coverage.attempted - 1,
        behaviour: 'invalid',
        cost: 'unassessed',
        overall: 'invalid',
        reason: 'Invalid case or contract',
      });
      continue;
    }
    try {
      const r = await investigate(s, c, failure ? 0 : options.attempts, signal);
      details.push({
        index: coverage.attempted - 1,
        behaviour: r.stable ? r.reduced.behaviour : 'inconclusive',
        cost: r.stable ? r.reduced.cost : 'inconclusive',
        overall: r.overall,
      });
      if (r.overall === 'invalid') coverage.invalid++;
      else coverage.completed++;
      checkedPair ||= c.paired && r.original.behaviour !== 'invalid';
      if (!failure && r.overall === 'fail') failure = r;
      overall = verdict(overall, r.overall);
    } catch (e) {
      overall = verdict(overall, signal.aborted ? 'inconclusive' : 'error');
      reasons.push(e instanceof ExecutionError ? e.message : 'Execution failure or interruption');
      details.push({
        index: coverage.attempted - 1,
        behaviour: signal.aborted ? 'inconclusive' : 'error',
        cost: e instanceof ExecutionError && e.measured > e.allowed ? 'fail' : 'unassessed',
        overall: signal.aborted ? 'inconclusive' : 'error',
      });
      coverage.interrupted++;
      if (signal.aborted) break;
    }
  }
  coverage.skipped = cases.length - coverage.attempted;
  if (!checkedPair || coverage.interrupted) {
    overall = verdict(overall, 'inconclusive');
    reasons.push('Required pair or plan incomplete');
  }
  const seed = options.seed ?? 1;
  const replay = failure ? await reproduction(s, failure.reduced.input, seed) : undefined;
  return { version: 1, seed, overall, coverage, reasons, failure, replay, cases, details };
}
