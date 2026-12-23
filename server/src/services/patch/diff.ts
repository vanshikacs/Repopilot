import { applyPatch, parsePatch, type StructuredPatch as ParsedDiff } from 'diff';
import type { Config } from '../../config.js';
import { isIgnoredPath } from '../../lib/files.js';
import { safeNormalizeRepoPath } from '../../lib/paths.js';
import type { Snapshot } from '../../types.js';

export interface DiffCheck {
  id: 'diff-parses' | 'paths-safe' | 'files-exist' | 'hunks-apply' | 'size-limits';
  label: string;
  status: 'pass' | 'fail';
  detail: string;
}

export interface PatchFile {
  path: string;
  status: 'modified' | 'added';
  additions: number;
  deletions: number;
  /** Result of applying the hunks to the snapshot content (never written to disk by this module). */
  newContent: string;
}

export interface DiffValidation {
  ok: boolean;
  checks: DiffCheck[];
  problems: string[];
  files: PatchFile[];
  additions: number;
  deletions: number;
}

const FORBIDDEN_PREFIXES = ['.git/', '.github/workflows/'];
const DEV_NULL = '/dev/null';

function stripPrefix(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const clean = name.split('\t')[0]!.trim();
  if (clean === DEV_NULL) return DEV_NULL;
  return clean.replace(/^[ab]\//, '');
}

/**
 * Parse and strictly validate a unified diff against a repository snapshot.
 * Nothing is applied to disk: hunks are applied in memory to confirm they match the real file contents.
 */
export function validateUnifiedDiff(diffText: string, snapshot: Snapshot, limits: Pick<Config['limits'], 'maxPatchFiles' | 'maxPatchChangedLines'>): DiffValidation {
  const checks: DiffCheck[] = [];
  const problems: string[] = [];
  const fail = (id: DiffCheck['id'], label: string, detail: string) => {
    checks.push({ id, label, status: 'fail', detail });
    problems.push(detail);
  };
  const result = (files: PatchFile[] = []): DiffValidation => ({
    ok: problems.length === 0,
    checks,
    problems,
    files,
    additions: files.reduce((s, f) => s + f.additions, 0),
    deletions: files.reduce((s, f) => s + f.deletions, 0)
  });

  let parsed: ParsedDiff[];
  try {
    if (!diffText.trim()) throw new Error('The diff is empty.');
    parsed = parsePatch(diffText);
  } catch (err) {
    fail('diff-parses', 'Diff is well-formed', `The diff could not be parsed: ${(err as Error).message}`);
    return result();
  }
  const withHunks = parsed.filter((p) => p.hunks.length > 0);
  if (withHunks.length === 0) {
    fail('diff-parses', 'Diff is well-formed', 'The diff contains no changes (no hunks).');
    return result();
  }
  checks.push({ id: 'diff-parses', label: 'Diff is well-formed', status: 'pass', detail: `${withHunks.length} file diff(s), ${withHunks.reduce((s, p) => s + p.hunks.length, 0)} hunk(s) parsed.` });

  // Paths
  const targets: Array<{ patch: ParsedDiff; path: string; isNew: boolean }> = [];
  const pathProblems: string[] = [];
  for (const p of withHunks) {
    const oldName = stripPrefix(p.oldFileName);
    const newName = stripPrefix(p.newFileName);
    if (!newName || newName === DEV_NULL) {
      pathProblems.push('File deletion is not supported in proposed patches.');
      continue;
    }
    if (oldName && oldName !== DEV_NULL && oldName !== newName) {
      pathProblems.push(`Renaming files is not supported (${oldName} → ${newName}).`);
      continue;
    }
    const norm = safeNormalizeRepoPath(newName);
    if (!norm) {
      pathProblems.push(`Unsafe or invalid path: ${newName}`);
      continue;
    }
    if (isIgnoredPath(norm) || FORBIDDEN_PREFIXES.some((f) => norm.startsWith(f))) {
      pathProblems.push(`Changes to ${norm} are not allowed (vendored, generated, or CI-sensitive path).`);
      continue;
    }
    targets.push({ patch: p, path: norm, isNew: oldName === DEV_NULL });
  }
  if (pathProblems.length) fail('paths-safe', 'Paths are inside the repository', pathProblems.join(' '));
  else checks.push({ id: 'paths-safe', label: 'Paths are inside the repository', status: 'pass', detail: `All ${targets.length} path(s) are relative, normalised and allowed.` });

  // Existence
  const missing = targets.filter((t) => !t.isNew && !snapshot.files[t.path]);
  const clash = targets.filter((t) => t.isNew && (snapshot.files[t.path] || snapshot.tree.some((e) => e.path === t.path)));
  if (missing.length) fail('files-exist', 'Target files exist in the snapshot', `Not found in the retrieved snapshot: ${missing.map((m) => m.path).join(', ')}.`);
  else if (clash.length) fail('files-exist', 'Target files exist in the snapshot', `New-file diffs target paths that already exist: ${clash.map((m) => m.path).join(', ')}.`);
  else checks.push({ id: 'files-exist', label: 'Target files exist in the snapshot', status: 'pass', detail: targets.map((t) => (t.isNew ? `${t.path} (new)` : t.path)).join(', ') });

  // Size
  const changed = withHunks.reduce((s, p) => s + p.hunks.reduce((h, hk) => h + hk.lines.filter((l) => l.startsWith('+') || l.startsWith('-')).length, 0), 0);
  if (targets.length > limits.maxPatchFiles) fail('size-limits', 'Patch is small enough to review', `The patch touches ${targets.length} files; the limit is ${limits.maxPatchFiles}.`);
  else if (changed > limits.maxPatchChangedLines) fail('size-limits', 'Patch is small enough to review', `The patch changes ${changed} lines; the limit is ${limits.maxPatchChangedLines}.`);
  else checks.push({ id: 'size-limits', label: 'Patch is small enough to review', status: 'pass', detail: `${targets.length} file(s), ${changed} changed line(s) (limits: ${limits.maxPatchFiles} files / ${limits.maxPatchChangedLines} lines).` });

  if (problems.length) return result();

  // Hunk application (in memory only)
  const files: PatchFile[] = [];
  const applyProblems: string[] = [];
  for (const t of targets) {
    const base = t.isNew ? '' : snapshot.files[t.path]!.content;
    const out = applyPatch(base, t.patch, { fuzzFactor: 0 });
    if (out === false) {
      applyProblems.push(`The hunks for ${t.path} do not match the file's actual contents (context lines differ).`);
      continue;
    }
    let additions = 0;
    let deletions = 0;
    for (const h of t.patch.hunks) for (const l of h.lines) {
      if (l.startsWith('+')) additions++;
      else if (l.startsWith('-')) deletions++;
    }
    files.push({ path: t.path, status: t.isNew ? 'added' : 'modified', additions, deletions, newContent: out });
  }
  if (applyProblems.length) {
    fail('hunks-apply', 'Hunks apply cleanly to the real files', applyProblems.join(' '));
    return result();
  }
  checks.push({ id: 'hunks-apply', label: 'Hunks apply cleanly to the real files', status: 'pass', detail: 'Every hunk matched the retrieved file contents exactly (no fuzz).' });
  return result(files);
}
