import { z } from 'zod';
import {
  allowance,
  assess,
  controlledWindow,
  canonical,
  caseSchema,
  keySchema,
  same,
  worldSchema,
} from './model.js';
import type { Case, Key, Outcome, Suite } from './model.js';
import { investigate, validate } from './engine.js';
export const byteLimit = 512 * 1024;
const label = z.string().min(1).max(160);
const identity = z
  .object({
    suite: label,
    version: label,
    adapter: label,
    revision: label,
    fixture: z.string().regex(/^[0-9a-f]{64}$/),
    contract: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
const trace = z.object({ input: caseSchema, worlds: z.array(worldSchema).min(1).max(2) }).strict();
const environment = z
  .object({
    engine: z.literal('0.1.0'),
    dataloader: z.literal('2.2.3'),
    runtime: label,
    tree: z.literal('unknown'),
  })
  .strict();
function environmentInfo() {
  const runtime =
    typeof process === 'object' && typeof process.versions?.node === 'string'
      ? 'node ' + process.versions.node
      : 'browser';
  return { engine: '0.1.0', dataloader: '2.2.3', runtime, tree: 'unknown' } as const;
}
const reportSchema = z
  .object({
    environment,
    format: z.literal('repopilot.observation/1'),
    origin: z.enum(['synthetic', 'private-projection', 'pseudonymous']),
    identity,
    comparedFrom: identity.optional(),
    target: keySchema,
    seed: z.number().int(),
    trace,
    summary: z.enum(['pass', 'fail', 'inconclusive', 'invalid', 'unassessed']),
    stable: z.boolean(),
  })
  .strict();
export type Report = z.infer<typeof reportSchema>;
const payload = z
  .object({ format: z.literal('repopilot.replay/1'), identity, input: caseSchema, seed: z.number().int() })
  .strict();
export type Payload = z.infer<typeof payload>;
async function digest(data: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(data)));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
}
export function parseReplay(text: string): Payload {
  const raw = parseBounded(text);
  if (!raw || typeof raw !== 'object' || !('format' in raw) || raw.format !== 'repopilot.replay/1')
    throw Error('Incompatible replay format');
  return payload.parse(raw);
}
export async function safeIdentity(ident: Payload['identity']) {
  return {
    ...ident,
    suite: 'local-suite',
    adapter: 'adapter-' + (await digest([ident.adapter, ident.revision])).slice(0, 12),
    version: 'withheld',
    revision: 'withheld',
  };
}
export async function identify<T>(s: Suite<T>) {
  return identity.parse({
    suite: s.id,
    version: s.version,
    adapter: s.adapter,
    revision: s.revision,
    fixture: await digest([s.rows, s.target, s.replacement, s.missingKeys]),
    contract: await digest([
      s.oracleVersion,
      s.independent,
      s.fixedContext,
      s.stable,
      s.unordered,
      s.duplicates,
      s.instrumentation,
      s.assessCost ?? true,
      s.nullPolicy ?? 'distinct',
      'cold-window/1',
    ]),
  });
}
export async function replay<T>(s: Suite<T>, raw: unknown, compare = false) {
  const p = payload.parse(raw),
    current = await identify(s);
  for (const key of Object.keys(current) as (keyof typeof current)[]) {
    if (compare && (key === 'adapter' || key === 'revision')) continue;
    if (current[key] !== p.identity[key]) throw Error('Incompatible ' + key);
  }
  return investigate(s, validate(s, p.input), 0);
}
export async function reproduction<T>(s: Suite<T>, input: Case, seed: number): Promise<Payload> {
  return payload.parse({ format: 'repopilot.replay/1', identity: await identify(s), input, seed });
}
/** Export only the explicitly selected witness. Trusted custom suites use local, opt-in projection export. */
export async function report<T>(
  s: Suite<T>,
  run: Awaited<ReturnType<typeof investigate>>,
  seed: number,
  origin: Report['origin'] = 'pseudonymous',
): Promise<Report> {
  const { input, worlds } = run.reduced;
  if (origin === 'pseudonymous') {
    const keys = new Map<Key, string>(),
      values = new Map<string, string>();
    function key(k: Key) {
      if (!keys.has(k)) keys.set(k, 'key-' + (keys.size + 1));
      return keys.get(k)!;
    }
    function token(v: unknown) {
      const id = canonical(v);
      if (!values.has(id)) values.set(id, 'projection-' + (values.size + 1));
      return values.get(id)!;
    }
    function hide(o: Outcome): Outcome {
      if (o.kind === 'missing') return o;
      if (o.kind === 'error') return { kind: 'error', code: token(o.code) };
      return {
        kind: 'value',
        value: o.value === null ? null : token(o.value),
        ...(o.key === undefined ? {} : { key: key(o.key) }),
      };
    }
    const safeInput = {
      ...input,
      delivery: input.delivery.map(key),
      slots: input.slots.map((s) => ({ ...s, key: key(s.key) })),
    };
    const safeWorlds = worlds.map((w) => ({
      ...w,
      expected: w.expected.map(hide),
      actual: w.actual.map(hide),
      dispatches: w.dispatches.map((d) => d.map(key)),
      reads: w.reads.map((r) => ({ keys: r.keys.map(key), returned: r.returned.map(key) })),
    }));
    const ident = await identify(s);
    return reportSchema.parse({
      environment: environmentInfo(),
      format: 'repopilot.observation/1',
      origin,
      identity: await safeIdentity(ident),
      target: key(s.target),
      seed,
      trace: { input: safeInput, worlds: safeWorlds },
      summary: run.overall,
      stable: run.stable,
    });
  }
  return reportSchema.parse({
    environment: environmentInfo(),
    format: 'repopilot.observation/1',
    origin,
    identity: await identify(s),
    target: s.target,
    seed,
    trace: { input, worlds },
    summary: run.overall,
    stable: run.stable,
  });
}
export function encodeReport(data: Report): string {
  const text = JSON.stringify(data);
  if (new TextEncoder().encode(text).length > byteLimit)
    throw Error('Report exceeds export limit; select a smaller projection');
  return text;
}
export function parseBounded(text: string): unknown {
  if (new TextEncoder().encode(text).length > byteLimit) throw Error('File size limit exceeded');
  const obj: unknown = JSON.parse(text);
  function bound(x: unknown, depth: number) {
    if (depth > 12 || (typeof x === 'string' && x.length > 512)) throw Error('Report limits exceeded');
    if (x && typeof x === 'object') {
      const children = Object.values(x);
      if (children.length > 150) throw Error('Container size limit exceeded');
      for (const v of children) bound(v, depth + 1);
    }
  }
  bound(obj, 0);
  return obj;
}
export function importReport(text: string): Report {
  const r = reportSchema.parse(parseBounded(text)),
    { input, worlds } = r.trace;
  if (
    worlds.some(
      (w) =>
        w.assessCost !== worlds[0].assessCost ||
        w.complete !== worlds[0].complete ||
        w.nullPolicy !== worlds[0].nullPolicy,
    )
  )
    throw Error('Inconsistent world policy');
  if (worlds.length !== (input.paired ? 2 : 1)) throw Error('Invalid world count');
  for (const w of worlds) {
    if (
      w.actual.length !== input.slots.length ||
      w.expected.length !== input.slots.length ||
      w.allowance !== allowance(input)
    )
      throw Error('Inconsistent trace');
    if (w.cacheHits > input.slots.length || w.controlled !== controlledWindow(input, w))
      throw Error('Inconsistent dispatch trace');
    if (
      w.reads.some(
        (read) =>
          !same(
            read.returned,
            input.delivery.filter((k) => read.keys.includes(k)),
          ),
      )
    )
      throw Error('Invalid delivery trace');
  }
  const observed = assess(input, worlds, r.target);
  if (!r.stable && observed.overall !== 'fail') throw Error('Invalid instability claim');
  if ((r.stable ? observed.overall : 'inconclusive') !== r.summary)
    throw Error('Summary disagrees with trace');
  return r;
}
