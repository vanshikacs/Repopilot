import { readFile } from 'node:fs/promises';
import { applyPatch, parsePatch } from 'diff';
import type { Config } from '../../config.js';
import { safeNormalizeRepoPath } from '../../lib/paths.js';
import type { Snapshot } from '../../types.js';
import { FixtureProvider } from '../github/fixtureProvider.js';

export type FileTree = Record<string, string>;

export interface TrustedTrees {
  /** The bundled fixture exactly as shipped (contains the documented bug). */
  original: FileTree;
  /** The bundled fixture with the shipped reference patch applied, or null if the patch could not be applied. */
  referencePatched: FileTree | null;
  referencePatchText: string | null;
}

/** Read the bundled fixture from disk (this is first-party code that ships with RepoPilot). */
export async function loadTrustedTrees(config: Config): Promise<TrustedTrees> {
  const provider = new FixtureProvider(config.fixtureDir);
  const tree = await provider.getTree();
  const original: FileTree = {};
  for (const e of tree.entries) {
    if (e.type !== 'file') continue;
    const text = await provider.getFile('', '', e.path);
    if (text !== null) original[e.path] = text;
  }

  let referencePatchText: string | null = null;
  try {
    referencePatchText = await readFile(config.referencePatchPath, 'utf8');
  } catch {
    return { original, referencePatched: null, referencePatchText: null };
  }

  const patched: FileTree = { ...original };
  try {
    for (const p of parsePatch(referencePatchText)) {
      const name = (p.newFileName ?? '').replace(/^[ab]\//, '');
      const path = safeNormalizeRepoPath(name);
      if (!path || original[path] === undefined) return { original, referencePatched: null, referencePatchText };
      const out = applyPatch(original[path]!, p, { fuzzFactor: 0 });
      if (out === false) return { original, referencePatched: null, referencePatchText };
      patched[path] = out;
    }
  } catch {
    return { original, referencePatched: null, referencePatchText };
  }
  return { original, referencePatched: patched, referencePatchText };
}

export function treesEqual(a: FileTree, b: FileTree): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

/** The snapshot's retrieved files as a path→content tree. */
export function snapshotTree(snapshot: Snapshot): FileTree {
  const out: FileTree = {};
  for (const f of Object.values(snapshot.files)) out[f.path] = f.content;
  return out;
}

export type TrustLabel = 'bundled-fixture' | 'bundled-fixture-with-reference-patch';

/**
 * The execution safety rule: only a tree that is byte-identical to trusted first-party code may be executed.
 * Anything else (live repositories, AI patches that produce different code) is untrusted and is never run here.
 */
export function classifyTrust(candidate: FileTree, trusted: TrustedTrees): TrustLabel | null {
  if (treesEqual(candidate, trusted.original)) return 'bundled-fixture';
  if (trusted.referencePatched && treesEqual(candidate, trusted.referencePatched)) return 'bundled-fixture-with-reference-patch';
  return null;
}
