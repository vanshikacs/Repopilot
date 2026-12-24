import { identify } from './identity.js';
import DataLoader from 'dataloader';
import {
  allowance,
  assess,
  canonical,
  controlledWindow,
  caseSchema,
  KeyError,
  keySchema,
  outcomeSchema,
  same,
  snapshotSuite,
} from './model.js';
import type { Case, Key, Outcome, Suite, World } from './model.js';

type ConfirmedFinding = {
  behaviour: 'error' | 'fail';
  cost: 'unassessed' | 'fail';
  measured: number;
  allowed: number;
  readWorld: number;
  mismatchWorld?: number;
};
const completedWorlds = new WeakMap<ExecutionError, World[]>();
const interruptedReads = new WeakMap<ExecutionError, World['reads']>();
export class ExecutionError extends Error {
  confirmed?: ConfirmedFinding;
  /** Local evidence for a confirmed, incomplete pair. May contain private projections. */
  witness?: {
    input: Case;
    completed: World[];
    reads: World['reads'];
    identity: Awaited<ReturnType<typeof identify>>;
  };
  constructor(
    readonly stage: 'oracle' | 'setup' | 'batch' | 'shape' | 'result' | 'timeout' | 'interrupted',
    readonly measured: number,
    readonly allowed: number,
    readonly complete: boolean,
  ) {
    super('Lookup execution failed at ' + stage);
  }
}
export function validate<T>(s: Suite<T>, input: Case) {
  const c = caseSchema.parse(input);
  if (
    ![s.stable, s.fixedContext, s.independent, s.unordered, s.duplicates].every(
      (v) => typeof v === 'boolean',
    ) ||
    !['partial', 'complete'].includes(s.instrumentation) ||
    (s.assessCost !== undefined && typeof s.assessCost !== 'boolean') ||
    (s.nullPolicy !== undefined &&
      !['distinct', 'null-means-missing', 'indistinguishable'].includes(s.nullPolicy))
  )
    throw Error('Invalid read contract');
  if (s.rows.length > 64 || s.missingKeys.length > 64) throw Error('Fixture limit');
  s.missingKeys.forEach((k) => keySchema.parse(k));
  if (canonical([s.rows, s.replacement]).length > 65536) throw Error('Fixture byte budget exceeded');
  const keys = s.rows.map((r) => keySchema.parse(r.key));
  if (
    ![s.id, s.version, s.adapter, s.revision, s.oracleVersion].every(
      (x) => typeof x === 'string' && x.length > 0 && x.length <= 160,
    )
  )
    throw Error('Missing suite or adapter identity');
  if (keys.length > 64 || new Set([...keys, ...s.missingKeys]).size !== keys.length + s.missingKeys.length)
    throw Error('Conflicting fixture identities');
  if (!s.stable || !s.fixedContext || (c.paired && !s.independent)) throw Error('Unsupported read contract');
  if (
    !keys.includes(s.target) ||
    c.delivery.length !== keys.length ||
    !keys.every((k) => c.delivery.includes(k))
  )
    throw Error('Invalid delivery permutation or target');
  if (!s.unordered && !same(c.delivery, keys)) throw Error('Unsupported delivery change');
  if (!s.duplicates && new Set(c.slots.map((s) => s.key)).size !== c.slots.length)
    throw Error('Unsupported duplicate');
  if (c.slots.some((x) => !keys.includes(x.key) && !s.missingKeys.includes(x.key)))
    throw Error('Undeclared key');
  return c;
}
async function world<T>(s: Suite<T>, c: Case, after: boolean, signal?: AbortSignal): Promise<World> {
  const deadline = performance.now() + 1500;
  const rows = structuredClone(s.rows);
  if (after) rows.find((r) => r.key === s.target)!.data = structuredClone(s.replacement);
  const allowed = allowance(c);
  let expected: Outcome[];
  try {
    expected = c.slots.map((slot) => outcomeSchema.parse(s.oracle(slot.key, structuredClone(rows))));
  } catch {
    throw new ExecutionError('oracle', 0, allowed, false);
  }
  const lookup = new Map(rows.map((r) => [r.key, r]));
  const result: World = {
    expected,
    actual: [],
    dispatches: [],
    reads: [],
    setupReads: 0,
    cacheHits: 0,
    allowance: allowed,
    assessCost: s.assessCost ?? true,
    controlled: false,
    complete: s.instrumentation === 'complete',
    nullPolicy: s.nullPolicy ?? 'distinct',
  };
  const callbacks: (() => void)[] = [];
  let open = true,
    started = false;
  const error = (stage: ExecutionError['stage']) =>
    new ExecutionError(stage, result.reads.length, allowed, result.complete);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    signal?.throwIfAborted();
    const batch = s.create(async (keys) => {
      if (keys.some((k) => !keySchema.safeParse(k).success)) throw Error('Invalid backend key');
      if (!open || result.reads.length + (result.setupReads ?? 0) >= 128 || keys.length > 64)
        throw Error('Read limit');
      const returned = c.delivery.filter((k) => keys.includes(k));
      if (started) result.reads.push({ keys: [...keys], returned });
      else result.setupReads = (result.setupReads ?? 0) + 1;
      return structuredClone(returned.map((k) => lookup.get(k)!));
    });
    class SlotRejection extends Error {
      constructor(readonly code: string) {
        super('Declared slot rejection');
      }
    }
    class ObservedCache extends Map<Key, Promise<Outcome>> {
      override get(key: Key) {
        const hit = super.get(key);
        if (hit) result.cacheHits++;
        return hit;
      }
    }
    const make = s.createLoader ?? ((fn, opts) => new DataLoader<Key, Outcome>(fn, opts));
    const loader = make(
      async (keys) => {
        if (!open || result.dispatches.length >= 64 || keys.length > 64) throw Error('Dispatch limit');
        result.dispatches.push([...keys]);
        let values: readonly (Outcome | Error)[];
        try {
          values = await batch(keys);
        } catch {
          throw error('batch');
        }
        if (!Array.isArray(values) || values.length !== keys.length) throw error('shape');
        // Only per-key errors returned as slots can become declared error outcomes.
        return values.map((v) =>
          v instanceof KeyError ? new SlotRejection(v.code) : outcomeSchema.parse(v),
        );
      },
      {
        cache: c.cache,
        cacheMap: c.cache ? new ObservedCache() : null,
        maxBatchSize: c.limit ?? Infinity,
        batchScheduleFn: (fn) => {
          if (callbacks.length >= 64) throw Error('Scheduler limit');
          callbacks.push(fn);
        },
      },
    );
    started = true;
    const pending = Promise.all(
      c.slots.map(async (slot) => {
        try {
          return outcomeSchema.parse(await loader.load(slot.key));
        } catch (e) {
          if (e instanceof SlotRejection) return outcomeSchema.parse({ kind: 'error', code: e.code });
          throw e instanceof ExecutionError ? e : error('result');
        }
      }),
    );
    void pending.catch(() => {}); // A custom scheduler can fail before the deadline race is installed.
    for (const dispatch of callbacks) dispatch();
    const interruption = new Promise<never>((_, reject) => {
      onAbort = () => reject(error('interrupted'));
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => reject(error('timeout')), Math.max(0, deadline - performance.now()));
    });
    result.actual = await Promise.race([pending, interruption]);
    if (performance.now() >= deadline) throw error('timeout');
    signal?.throwIfAborted();
    result.controlled = controlledWindow(c, result);
    return result;
  } catch (e) {
    if (signal?.aborted) throw error('interrupted');
    const failure = e instanceof ExecutionError ? e : error(started ? 'batch' : 'setup');
    interruptedReads.set(failure, structuredClone(result.reads));
    throw failure;
  } finally {
    open = false;
    clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
  }
}
export async function observe<T>(suite: Suite<T>, input: Case, signal?: AbortSignal) {
  const s = snapshotSuite(suite);
  const c = validate(s, input);
  const worlds = [await world(s, c, false, signal)];
  if (c.paired) {
    try {
      worlds.push(await world(s, c, true, signal));
    } catch (e) {
      if (e instanceof ExecutionError) completedWorlds.set(e, worlds);
      throw e;
    }
  }
  return { input: c, worlds, ...assess(c, worlds, s.target) };
}
export type Observation = Awaited<ReturnType<typeof observe>>;
function fingerprint(o: Observation) {
  return canonical({
    behaviour: o.behaviour,
    cost: o.cost,
    wrong: o.mismatches.map((m) => [m.world, m.key, m.id, m.expected, m.actual]),
    changes: [o.expectedChanges, o.actualChanges],
    excess: o.worlds.map((w) => Math.max(0, w.reads.length - w.allowance)),
  });
}
export async function investigate<T>(s: Suite<T>, input: Case, attemptLimit = 32, signal?: AbortSignal) {
  if (!Number.isInteger(attemptLimit) || attemptLimit < 0 || attemptLimit > 64)
    throw Error('Invalid reduction limit');
  s = snapshotSuite(s);
  input = validate(s, input);
  const identity = await identify(s);
  const original = await observe(s, input, signal).catch(async (error: unknown) => {
    if (!(error instanceof ExecutionError) || signal?.aborted) throw error;
    const prefix = completedWorlds.get(error) ?? [];
    const initial = prefix.length ? assess({ ...input, paired: false }, prefix, s.target) : undefined;
    const precedingExcess = initial?.cost === 'fail';
    const costFailure = precedingExcess || (s.assessCost !== false && error.measured > error.allowed);
    if (initial?.behaviour !== 'fail' && !costFailure) throw error;
    // An incomplete pair cannot establish an intervention. Confirm only the direct
    // observations that actually occurred before the failure.
    try {
      await observe(s, input, signal);
    } catch (again) {
      if (
        again instanceof ExecutionError &&
        again.stage === error.stage &&
        again.measured === error.measured &&
        same(completedWorlds.get(again) ?? [], prefix) &&
        same(interruptedReads.get(again) ?? [], interruptedReads.get(error) ?? [])
      ) {
        error.witness = { input, completed: prefix, reads: interruptedReads.get(error) ?? [], identity };
        error.confirmed = {
          behaviour: initial?.behaviour === 'fail' ? 'fail' : 'error',
          cost: costFailure ? 'fail' : 'unassessed',
          measured: precedingExcess ? prefix[0].reads.length : error.measured,
          allowed: error.allowed,
          readWorld: precedingExcess ? 0 : prefix.length,
          ...(initial?.behaviour === 'fail' ? { mismatchWorld: 0 } : {}),
        };
      }
    }
    throw error;
  });
  let reduced = original;
  const history: { removed: number[]; accepted: boolean }[] = [];
  let stable = true;
  const replays: Observation[] = [];
  let replayErrors = 0;
  async function confirm(reference: Observation) {
    try {
      const observed = await observe(s, reference.input, signal);
      replays.push(observed);
      return same(observed, reference);
    } catch {
      signal?.throwIfAborted();
      replayErrors++;
      return false;
    }
  }
  if (original.overall === 'fail') {
    stable = await confirm(original);
    for (let width = Math.ceil(input.slots.length / 2); stable && width >= 1; width = Math.floor(width / 2)) {
      let i = 0;
      while (i < reduced.input.slots.length && history.length < attemptLimit) {
        const removed = reduced.input.slots.slice(i, i + width).map((x) => x.id);
        const slots = reduced.input.slots.filter((x) => !removed.includes(x.id));
        let next: Observation | undefined;
        try {
          next = await observe(s, { ...input, slots }, signal);
        } catch {
          signal?.throwIfAborted();
        }
        const accepted =
          !!next &&
          next.validIntervention &&
          next.overall === 'fail' &&
          fingerprint(next) === fingerprint(original);
        history.push({ removed, accepted });
        if (accepted && next) reduced = next;
        else i += width;
      }
    }
    for (let i = 0; i < 2; i++) {
      const matched = await confirm(reduced);
      stable = stable && matched;
    }
  }
  return {
    identity,
    original,
    reduced,
    history,
    replays,
    replayErrors,
    stable,
    overall: stable ? reduced.overall : ('inconclusive' as const),
    stop: !stable
      ? 'unstable'
      : original.overall !== 'fail'
        ? 'no failure'
        : history.length >= attemptLimit
          ? 'attempt limit'
          : 'deletions checked',
  };
}
export function assertChecked(result: {
  overall: string;
  reduced?: Observation;
  failure?: { reduced: Observation };
}) {
  const observation = result.reduced ?? result.failure?.reduced;
  if (result.overall !== 'pass' && observation) {
    const slot = observation.mismatches[0]?.id;
    const w = observation.worlds.at(-1)!;
    throw Error(
      'Lookup ' +
        result.overall +
        '; behaviour ' +
        observation.behaviour +
        (slot === undefined ? '' : ' at occurrence ' + slot) +
        '; reads ' +
        w.reads.length +
        ' / ' +
        w.allowance,
    );
  }
  if (result.overall !== 'pass')
    throw Error(
      'Lookup verification ' + result.overall + '; inspect the ordered outcomes and backend read budget.',
    );
}
