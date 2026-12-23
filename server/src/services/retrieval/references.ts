import { safeNormalizeRepoPath } from '../../lib/paths.js';
import type { Reference, Snapshot } from '../../types.js';

/**
 * Check a (possibly model-produced) reference against the indexed snapshot.
 * A reference is "verified" only if the file exists in the snapshot and, when line numbers are given,
 * they fall inside the file. Anything else is returned with verified=false so the UI never shows it as evidence.
 */
export function validateReference(snapshot: Snapshot, ref: { path: unknown; startLine?: unknown; endLine?: unknown }): Reference {
  const path = typeof ref.path === 'string' ? (safeNormalizeRepoPath(ref.path) ?? String(ref.path)) : String(ref.path ?? '');
  const file = snapshot.files[path];
  const start = Number.isInteger(ref.startLine) ? (ref.startLine as number) : undefined;
  const end = Number.isInteger(ref.endLine) ? (ref.endLine as number) : start;
  if (!file) return { path, startLine: start, endLine: end, verified: false };
  if (start !== undefined) {
    const okRange = start >= 1 && (end ?? start) >= start && (end ?? start) <= file.lineCount;
    if (!okRange) return { path, startLine: start, endLine: end, verified: false };
  }
  return { path, startLine: start, endLine: end, verified: true };
}

export function validateReferences(snapshot: Snapshot, refs: Array<{ path: unknown; startLine?: unknown; endLine?: unknown }>): Reference[] {
  const seen = new Set<string>();
  const out: Reference[] = [];
  for (const r of refs) {
    const v = validateReference(snapshot, r);
    const key = `${v.path}:${v.startLine ?? ''}-${v.endLine ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}
