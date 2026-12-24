import { z } from 'zod';
import { canonical, type Suite } from './model.js';
const label = z.string().min(1).max(160);
export const identity = z
  .object({
    suite: label,
    version: label,
    adapter: label,
    revision: label,
    fixture: z.string().regex(/^[0-9a-f]{64}$/),
    contract: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export async function digest(data: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(data)));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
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
      'cold-window/2',
    ]),
  });
}
