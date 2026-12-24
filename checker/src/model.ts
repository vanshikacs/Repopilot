import { z } from 'zod';
import type DataLoader from 'dataloader';

export const keySchema = z.union([z.string().max(160), z.number().finite()]);
export type Key = z.infer<typeof keySchema>;
export type Projection = Key | boolean | null | Projection[] | { [field: string]: Projection };
function projection(depth: number): z.ZodType<Projection, z.ZodTypeDef, unknown> {
  const leaf = z.union([keySchema, z.boolean(), z.null()]);
  if (depth === 0) return leaf;
  const child = projection(depth - 1);
  const record = z
    .custom<Record<string, unknown>>((value) => {
      if (!value || typeof value !== 'object') return false;
      const prototype = Object.getPrototypeOf(value);
      return (
        (prototype === null || prototype === Object.prototype) &&
        Reflect.ownKeys(value).length === Object.keys(value).length
      );
    })
    .transform((v) => Object.entries(v))
    .pipe(z.array(z.tuple([z.string().max(64), child])).max(16))
    .transform((entries) => Object.fromEntries(entries) as Record<string, Projection>);
  return z.union([leaf, z.array(child).max(16), record]);
}
const scalar = projection(3);
export const outcomeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('value'), value: scalar, key: keySchema.optional() }).strict(),
  z.object({ kind: z.literal('missing') }).strict(),
  z.object({ kind: z.literal('error'), code: z.string().min(1).max(80) }).strict(),
]);
export type Outcome = z.infer<typeof outcomeSchema>;
export const outcome = (value: Projection, key?: Key): Outcome =>
  key === undefined ? { kind: 'value', value } : { kind: 'value', value, key };
export const missing: Outcome = { kind: 'missing' };
export class KeyError extends Error {
  constructor(readonly code: string) {
    super('Declared per-key error');
  }
}
const keys = z.array(keySchema).max(64);
export const caseSchema = z
  .object({
    slots: z.array(z.object({ id: z.number().int().nonnegative(), key: keySchema }).strict()).max(64),
    delivery: keys,
    cache: z.boolean(),
    limit: z.number().int().min(1).max(64).nullable(),
    paired: z.boolean(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (
      new Set(c.slots.map((s) => s.id)).size !== c.slots.length ||
      new Set(c.delivery).size !== c.delivery.length
    )
      ctx.addIssue({ code: 'custom', message: 'Repeated occurrence identity or delivery key' });
  });
export type Case = z.infer<typeof caseSchema>;
export interface Row<T> {
  key: Key;
  data: T;
}
export type Read<T> = (keys: readonly Key[]) => Promise<Row<T>[]>;
export type Batch = (keys: readonly Key[]) => Promise<readonly (Outcome | Error)[]>;
export interface Suite<T> {
  id: string;
  version: string;
  adapter: string;
  revision: string;
  oracleVersion: string;
  rows: Row<T>[];
  target: Key;
  replacement: T;
  missingKeys: Key[];
  independent: boolean;
  stable: boolean;
  fixedContext: boolean;
  unordered: boolean;
  duplicates: boolean;
  instrumentation: 'complete' | 'partial';
  assessCost?: boolean;
  nullPolicy?: 'distinct' | 'null-means-missing' | 'indistinguishable';
  oracle: (key: Key, rows: readonly Row<T>[]) => Outcome;
  create: (read: Read<T>) => Batch;
  createLoader?: (
    batch: DataLoader.BatchLoadFn<Key, Outcome>,
    options: DataLoader.Options<Key, Outcome>,
  ) => Pick<DataLoader<Key, Outcome>, 'load'>;
}
// Capture declared world data before any asynchronous candidate or oracle code runs.
export function snapshotSuite<T>(s: Suite<T>): Suite<T> {
  return {
    ...s,
    rows: structuredClone(s.rows),
    replacement: structuredClone(s.replacement),
    missingKeys: [...s.missingKeys],
  };
}
export const same = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);
export function canonical(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw Error('Use plain JSON fixture data');
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    );
  if (
    ['undefined', 'function', 'symbol', 'bigint'].includes(typeof value) ||
    (typeof value === 'number' && !Number.isFinite(value))
  )
    throw Error('Unsupported projection');
  return JSON.stringify(value);
}
export const statuses = ['pass', 'fail', 'inconclusive', 'invalid', 'error', 'unassessed'] as const;
export type Status = (typeof statuses)[number];
export function verdict(...parts: Status[]): Status {
  for (const status of ['fail', 'error', 'invalid', 'inconclusive', 'unassessed'] as const)
    if (parts.includes(status)) return status;
  return parts.length ? 'pass' : 'unassessed';
}
export const worldSchema = z
  .object({
    expected: z.array(outcomeSchema).max(64),
    actual: z.array(outcomeSchema).max(64),
    dispatches: z.array(keys).max(64),
    reads: z.array(z.object({ keys, returned: keys }).strict()).max(128),
    setupReads: z.number().int().min(0).max(128).optional(),
    cacheHits: z.number().int().min(0).max(64),
    allowance: z.number().int().min(0).max(64),
    complete: z.boolean(),
    assessCost: z.boolean(),
    controlled: z.boolean(),
    nullPolicy: z.enum(['distinct', 'null-means-missing', 'indistinguishable']),
  })
  .strict();
export type World = z.infer<typeof worldSchema>;
export function controlledWindow(c: Case, w: World) {
  const requested = c.slots.map((slot) => slot.key);
  const keys = c.cache ? [...new Set(requested)] : requested;
  return (
    !w.setupReads &&
    same(w.dispatches.flat(), keys) &&
    w.cacheHits === requested.length - keys.length &&
    w.dispatches.every((d) => d.length > 0 && d.length <= (c.limit ?? 64))
  );
}
export function assess(c: Case, worlds: World[], target: Key) {
  const first = worlds[0],
    last = worlds.at(-1)!;
  const ambiguous = (o: Outcome) =>
    o.kind === 'missing' || (o.kind === 'value' && o.value === null && o.key === undefined);
  const equivalent = (a: Outcome, b: Outcome, w: World) =>
    same(a, b) || (w.nullPolicy !== 'distinct' && ambiguous(a) && ambiguous(b));
  const changed = (side: 'actual' | 'expected') =>
    c.slots.filter((_, i) => !equivalent(first[side][i], last[side][i], first)).map((s) => s.id);
  const expectedChanges = changed('expected'),
    actualChanges = changed('actual');
  const uncheckable = worlds.some(
    (w) => w.nullPolicy === 'indistinguishable' && [...w.actual, ...w.expected].some(ambiguous),
  );
  const mismatches = worlds.flatMap((w, world) =>
    c.slots.flatMap((s, i) =>
      equivalent(w.expected[i], w.actual[i], w)
        ? []
        : [{ world, id: s.id, key: s.key, expected: w.expected[i], actual: w.actual[i] }],
    ),
  );
  const invalid =
    c.paired &&
    (!expectedChanges.length ||
      !same(
        expectedChanges,
        c.slots.filter((s) => s.key === target).map((s) => s.id),
      ));
  const controlled = worlds.every((w) => w.controlled);
  const comparable =
    controlled && (!c.paired || (same(first.dispatches, last.dispatches) && same(first.reads, last.reads)));
  const behaviour: Status = mismatches.length
    ? 'fail'
    : invalid
      ? 'invalid'
      : uncheckable || !comparable
        ? 'inconclusive'
        : 'pass';
  const cost: Status = !first.assessCost
    ? 'unassessed'
    : worlds.some((w) => w.reads.length > w.allowance)
      ? 'fail'
      : worlds.every((w) => w.complete && !w.setupReads)
        ? 'pass'
        : 'inconclusive';
  return {
    behaviour,
    cost,
    overall: verdict(behaviour, cost),
    mismatches,
    expectedChanges,
    actualChanges,
    comparable,
    validIntervention: !invalid,
  };
}
export function allowance(c: Case) {
  const n = c.cache ? new Set(c.slots.map((s) => s.key)).size : c.slots.length;
  return n === 0 ? 0 : c.limit === null ? 1 : Math.ceil(n / c.limit);
}
