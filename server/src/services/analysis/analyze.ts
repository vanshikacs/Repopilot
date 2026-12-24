import type { Config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { mapLimit } from '../../lib/concurrency.js';
import { classifyFile, fetchPriority, isIgnoredPath, languageOf } from '../../lib/files.js';
import { safeNormalizeRepoPath } from '../../lib/paths.js';
import type { RepoFile, Snapshot, TreeEntry } from '../../types.js';
import type { RepoProvider } from '../github/provider.js';
import { extractImports } from './imports.js';

/** Bump when snapshot structure or extraction logic changes so stale cache entries are never reused. */
export const ANALYSIS_VERSION = 1;

const CACHE_TTL_MS = 15 * 60_000;
const CACHE_MAX = 50;
const cache = new Map<string, { at: number; snapshot: Snapshot }>();

export function clearSnapshotCache(): void {
  cache.clear();
}

function cacheGet(key: string): Snapshot | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.snapshot;
}

function cacheSet(key: string, snapshot: Snapshot): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), snapshot });
}

export interface AnalyzeResult {
  snapshot: Snapshot;
  fromCache: boolean;
}

export async function buildSnapshot(provider: RepoProvider, owner: string, name: string, config: Config): Promise<AnalyzeResult> {
  const { limits } = config;
  const repo = await provider.getRepo(owner, name);
  if (repo.empty) throw new AppError('REPOSITORY_EMPTY', 'This repository is empty.', { hint: 'Push some files first, or try a different repository.' });

  const ref = repo.defaultBranch;
  const treeResult = await provider.getTree(owner, name, ref);
  if (provider.source === 'live' && !treeResult.commitSha) throw new AppError('GITHUB_UNAVAILABLE', 'No immutable tree revision was returned.');
  const cacheKey = `${provider.source}:${repo.fullName}@${treeResult.commitSha ?? ref}:v${ANALYSIS_VERSION}`;

  // Only live snapshots are cached; the fixture is local and cheap, and demo reset must always be fresh.
  if (provider.source === 'live') {
    const hit = cacheGet(cacheKey);
    if (hit) return { snapshot: hit, fromCache: true };
  }

  const notes: string[] = [];
  let entries: TreeEntry[] = treeResult.entries.filter((e) => safeNormalizeRepoPath(e.path) !== null);
  let treeTruncated = treeResult.truncated;
  if (entries.length > limits.maxTreeEntries) {
    entries = entries.slice(0, limits.maxTreeEntries);
    treeTruncated = true;
  }
  if (treeTruncated) notes.push('The repository tree was truncated; some files are not part of this analysis.');
  if (entries.filter((e) => e.type === 'file').length === 0) {
    throw new AppError('REPOSITORY_EMPTY', 'No files were found in this repository.', { hint: 'Try a repository that contains source files.' });
  }

  const candidates = entries
    .filter((e) => e.type === 'file')
    .map((e) => ({ entry: e, score: fetchPriority(e.path, e.size ?? 0, limits.maxFileBytes) }))
    .filter((c): c is { entry: TreeEntry; score: number } => c.score !== null)
    .sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));

  const fileEntries = entries.filter((e) => e.type === 'file');
  const ignoredOrBinary = fileEntries.filter((e) => isIgnoredPath(e.path)).length;
  const oversized = fileEntries.filter((e) => (e.size ?? 0) > limits.maxFileBytes).length;

  // Bound the number of files and total bytes before any content is downloaded.
  const selected: TreeEntry[] = [];
  let totalBytes = 0;
  for (const c of candidates) {
    if (selected.length >= limits.maxFilesFetched) break;
    const size = c.entry.size ?? 0;
    if (totalBytes + size > limits.maxTotalBytes) continue;
    selected.push(c.entry);
    totalBytes += size;
  }

  const fetched = await mapLimit(selected, 6, async (entry) => {
    const text = await provider.getFile(owner, name, entry.path, treeResult.commitSha ?? ref);
    return { entry, text };
  });

  const files: Record<string, RepoFile> = {};
  let binarySkipped = 0;
  for (const { entry, text } of fetched) {
    if (text === null) { notes.push(`Selected file unavailable at the resolved revision: ${entry.path}`); continue; }
    if (text.includes('\0')) {
      binarySkipped += 1;
      continue;
    }
    files[entry.path] = {
      path: entry.path,
      size: entry.size ?? text.length,
      language: languageOf(entry.path),
      kind: classifyFile(entry.path),
      content: text,
      lineCount: text.split('\n').length
    };
  }

  const filesFetched = Object.keys(files).length;
  const skipped = fileEntries.length - filesFetched;
  if (oversized) notes.push(`${oversized} file(s) larger than ${Math.round(limits.maxFileBytes / 1000)} KB were not retrieved.`);
  if (ignoredOrBinary) notes.push(`${ignoredOrBinary} file(s) in vendored, generated or lockfile paths were ignored.`);
  if (binarySkipped) notes.push(`${binarySkipped} binary file(s) were skipped.`);
  if (selected.length < candidates.length) {
    notes.push(`Selected ${selected.length} of ${candidates.length} eligible files (limit: ${limits.maxFilesFetched} files / ${Math.round(limits.maxTotalBytes / 1000)} KB).`);
  }

  const known = new Set(Object.keys(files));
  for (const e of entries) if (e.type === 'file') known.add(e.path); // allow resolving edges to files that exist but were not fetched
  const { edges, unsupported } = extractImports(files, known);
  if (unsupported.length) notes.push(`Import relationships are only extracted for JavaScript/TypeScript and Python; ${unsupported.length} other source file(s) have no import edges.`);

  const snapshot: Snapshot = {
    cacheKey,
    source: provider.source,
    repo,
    ref,
    commitSha: treeResult.commitSha,
    fetchedAt: new Date().toISOString(),
    analysisVersion: ANALYSIS_VERSION,
    tree: entries,
    files,
    imports: edges,
    unsupportedImportFiles: unsupported,
    limits: { treeTruncated, totalFilesInTree: fileEntries.length, filesFetched, filesSkipped: skipped, notes }
  };
  if (provider.source === 'live') cacheSet(cacheKey, snapshot);
  return { snapshot, fromCache: false };
}
